import "server-only";
import { accountKind, type CategorizeEntry } from "@/lib/ai/categorize";
import { isoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

export interface UncategorizedEntry extends CategorizeEntry {
  where: string;
}

const transactionWhere = (userId: string) => ({
  userId,
  categoryId: null,
  kind: { in: ["ENTRADA" as const, "SAIDA" as const] },
});
const cardWhere = (userId: string) => ({ userId, categoryId: null, adjustmentKind: null });

export async function countUncategorized(userId: string, exclude: readonly string[] = []) {
  const skip = exclude.length ? { id: { notIn: [...exclude] } } : {};
  const [transactions, cardExpenses] = await Promise.all([
    prisma.transaction.count({ where: { ...transactionWhere(userId), ...skip } }),
    prisma.cardExpense.count({ where: { ...cardWhere(userId), ...skip } }),
  ]);
  return transactions + cardExpenses;
}

export async function loadUncategorized(userId: string, limit: number, exclude: readonly string[] = []) {
  const skip = exclude.length ? { id: { notIn: [...exclude] } } : {};
  const [transactions, cardExpenses] = await Promise.all([
    prisma.transaction.findMany({
      where: { ...transactionWhere(userId), ...skip },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: limit,
      select: {
        id: true,
        description: true,
        amount: true,
        date: true,
        merchant: { select: { name: true } },
        account: { select: { name: true, type: true } },
      },
    }),
    prisma.cardExpense.findMany({
      where: { ...cardWhere(userId), ...skip },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: limit,
      select: {
        id: true,
        description: true,
        amount: true,
        date: true,
        merchant: { select: { name: true } },
        card: { select: { name: true } },
      },
    }),
  ]);
  const entries: UncategorizedEntry[] = [
    ...transactions.map((row) => ({
      id: row.id,
      source: "transaction" as const,
      description: row.description,
      merchantName: row.merchant?.name ?? null,
      amount: row.amount.toNumber(),
      date: isoDay(row.date),
      account: accountKind(row.account.type),
      where: row.account.name,
    })),
    ...cardExpenses.map((row) => ({
      id: row.id,
      source: "card" as const,
      description: row.description,
      merchantName: row.merchant?.name ?? null,
      amount: -Math.abs(row.amount.toNumber()),
      date: isoDay(row.date),
      account: "credit_card" as const,
      where: row.card.name,
    })),
  ];
  return entries.sort((left, right) => right.date.localeCompare(left.date)).slice(0, limit);
}
