import "server-only";
import { merchantSelect, toMerchantDTO, type MerchantRow } from "@/lib/merchants/data";
import { getNetWorthHistory, reconstructNetWorthHistory } from "@/lib/net-worth";
import { prisma } from "@/lib/prisma";
import {
  buildRecap,
  parseRecapYear,
  recapYears,
  spendingRows,
  yearCutoff,
  yearStart,
  MIN_ACTIVE_MONTHS,
  MIN_SPENDING_ENTRIES,
} from "@/lib/recap-math";
import type { RecapMerchant, RecapPageData } from "@/lib/recap-types";

function recapMerchant(row: MerchantRow | null): RecapMerchant | null {
  const dto = toMerchantDTO(row);
  if (!dto) return null;
  return { id: dto.id, name: dto.name, color: dto.color, iconPath: dto.iconPath, imageUrl: dto.imageUrl };
}

export async function getRecapYears(userId: string, today = new Date()) {
  const [tx, card] = await Promise.all([
    prisma.transaction.aggregate({ where: { userId }, _min: { date: true } }),
    prisma.cardExpense.aggregate({ where: { userId }, _min: { date: true } }),
  ]);
  const dates = [tx._min.date, card._min.date].filter((date): date is Date => date != null);
  const earliest = dates.length ? new Date(Math.min(...dates.map((date) => date.getTime()))) : null;
  return recapYears(earliest, today);
}

const transactionSelect = {
  date: true,
  amount: true,
  kind: true,
  transferGroupId: true,
  description: true,
  category: { select: { name: true } },
  merchant: { select: merchantSelect },
  cofrinhoMovement: { select: { id: true } },
  investmentMovementMatch: { select: { transactionId: true } },
} as const;

async function loadLedger(userId: string, year: number) {
  const date = { gte: yearStart(year), lt: yearCutoff(year) };
  const [transactions, cardExpenses] = await Promise.all([
    prisma.transaction.findMany({
      where: { userId, date, kind: { in: ["ENTRADA", "SAIDA"] } },
      select: transactionSelect,
    }),
    prisma.cardExpense.findMany({
      where: { userId, date },
      select: {
        date: true,
        amount: true,
        description: true,
        category: { select: { name: true } },
        merchant: { select: merchantSelect },
      },
    }),
  ]);
  return {
    transactions: transactions.map((row) => ({
      date: row.date,
      amount: row.amount.toNumber(),
      kind: row.kind,
      transferGroupId: row.transferGroupId,
      savingsMove: row.cofrinhoMovement != null || row.investmentMovementMatch != null,
      description: row.description,
      categoryName: row.category?.name ?? null,
      merchant: recapMerchant(row.merchant),
    })),
    cardExpenses: cardExpenses.map((row) => ({
      date: row.date,
      amount: row.amount.toNumber(),
      description: row.description,
      categoryName: row.category?.name ?? null,
      merchant: recapMerchant(row.merchant),
    })),
  };
}

export async function hasRecap(userId: string, year: number) {
  const ledger = await loadLedger(userId, year);
  const rows = spendingRows(ledger.transactions, ledger.cardExpenses, year).filter((row) => row.spent > 0);
  const months = new Set(rows.map((row) => row.date.getUTCMonth()));
  return rows.length >= MIN_SPENDING_ENTRIES && months.size >= MIN_ACTIVE_MONTHS;
}

export async function getRecap(userId: string, rawYear: string | undefined): Promise<RecapPageData> {
  const today = new Date();
  const years = await getRecapYears(userId, today);
  const year = parseRecapYear(rawYear, years, today);
  const [ledger, charges, goals, jars, snapshots] = await Promise.all([
    loadLedger(userId, year),
    prisma.subscriptionCharge.findMany({
      where: { userId, dueDate: { gte: yearStart(year), lt: yearCutoff(year) } },
      select: { dueDate: true, amount: true, subscriptionId: true },
    }),
    prisma.goal.findMany({
      where: { userId },
      select: {
        name: true,
        target: true,
        current: true,
        updatedAt: true,
        cofrinhos: {
          where: { archivedAt: null },
          select: { balance: true, movements: { select: { date: true, amount: true, kind: true } } },
        },
      },
    }),
    prisma.cofrinho.findMany({
      where: { userId },
      select: { balance: true, movements: { select: { date: true, amount: true, kind: true } } },
    }),
    getNetWorthHistory(userId),
  ]);
  const netWorth = snapshots.length ? snapshots : await reconstructNetWorthHistory(userId);
  const jar = (row: (typeof jars)[number]) => ({
    balance: row.balance.toNumber(),
    movements: row.movements.map((movement) => ({
      date: movement.date,
      amount: movement.amount.toNumber(),
      kind: movement.kind,
    })),
  });
  const recap = buildRecap({
    year,
    today,
    ...ledger,
    subscriptionCharges: charges.map((charge) => ({
      date: charge.dueDate,
      amount: charge.amount.toNumber(),
      subscriptionId: charge.subscriptionId,
    })),
    goals: goals.map((goal) => ({
      name: goal.name,
      target: goal.target.toNumber(),
      current: goal.current.toNumber(),
      updatedAt: goal.updatedAt,
      jars: goal.cofrinhos.map(jar),
    })),
    jars: jars.map(jar),
    netWorth,
  });
  return { years, recap };
}
