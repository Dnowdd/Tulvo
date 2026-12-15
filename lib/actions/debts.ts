"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { parseDay, todayUtc } from "@/lib/dates";
import { DebtKind } from "@/lib/generated/prisma/enums";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export interface DebtInput {
  kind: DebtKind;
  counterpart: string;
  description: string;
  amount: number;
  dueDate: string | null;
}

async function parseInput(input: DebtInput) {
  const t = await getTranslations("debts.errors");
  if (!Object.values(DebtKind).includes(input.kind)) throw new Error(t("invalidKind"));
  const counterpart = input.counterpart.trim();
  if (!counterpart || counterpart.length > 60) throw new Error(t("invalidCounterpart"));
  const description = input.description.trim().slice(0, 120) || null;
  if (!Number.isFinite(input.amount) || input.amount <= 0 || input.amount > 999_999_999)
    throw new Error(t("invalidAmount"));
  const amount = Math.round(input.amount * 100) / 100;
  const dueDate = input.dueDate ? parseDay(input.dueDate) : null;
  return { kind: input.kind, counterpart, description, amount, dueDate };
}

export async function createDebt(input: DebtInput) {
  const user = await requireUser();
  const data = await parseInput(input);
  await prisma.debt.create({ data: { ...data, userId: user.id } });
  revalidatePath("/", "layout");
}

export async function updateDebt(id: string, input: DebtInput) {
  const user = await requireUser();
  const data = await parseInput(input);
  const where = { id, userId: user.id };
  if (data.kind === "A_RECEBER") {
    const t = await getTranslations("debts.errors");
    const updated = await prisma.$transaction(
      async (tx) => {
        const debt = await tx.debt.findUnique({ where, select: { loanLink: { select: { debtId: true } } } });
        if (!debt) throw new Error(t("notFound"));
        if (debt.loanLink) return false;
        await tx.debt.update({ where, data });
        return true;
      },
      { isolationLevel: "Serializable" },
    );
    if (!updated) return { error: t("linkedLoan") };
  } else {
    await prisma.debt.update({ where, data });
  }
  revalidatePath("/", "layout");
}

async function reverseSettlement(tx: Prisma.TransactionClient, transactionId: string) {
  const leg = await tx.transaction.findUnique({ where: { id: transactionId } });
  if (leg) {
    await tx.bankAccount.update({ where: { id: leg.accountId }, data: { balance: { decrement: leg.amount } } });
    await tx.transaction.delete({ where: { id: leg.id } });
  }
}

export async function settleDebt(id: string, accountId: string | null) {
  const user = await requireUser();
  const t = await getTranslations("debts.errors");
  const tTx = await getTranslations("debts.transactions");

  await prisma.$transaction(async (tx) => {
    const debt = await tx.debt.findFirst({ where: { id, userId: user.id, settledAt: null } });
    if (!debt) throw new Error(t("notFound"));

    let settleTransactionId: string | null = null;
    if (accountId) {
      const account = await tx.bankAccount.findFirst({
        where: { id: accountId, userId: user.id, archivedAt: null },
        select: { id: true },
      });
      if (!account) throw new Error(t("accountNotFound"));
      const signed = debt.kind === "A_RECEBER" ? debt.amount.toNumber() : -debt.amount.toNumber();
      const created = await tx.transaction.create({
        data: {
          userId: user.id,
          accountId: account.id,
          description: tTx(debt.kind === "A_RECEBER" ? "received" : "paid", { name: debt.counterpart }),
          amount: signed,
          date: todayUtc(),
          kind: "MOVIMENTACAO",
        },
      });
      await tx.bankAccount.update({ where: { id: account.id }, data: { balance: { increment: signed } } });
      settleTransactionId = created.id;
    }

    await tx.debt.update({ where: { id: debt.id }, data: { settledAt: new Date(), settleTransactionId } });
  });

  revalidatePath("/", "layout");
}

export async function reopenDebt(id: string) {
  const user = await requireUser();
  const t = await getTranslations("debts.errors");

  await prisma.$transaction(async (tx) => {
    const debt = await tx.debt.findFirst({ where: { id, userId: user.id, settledAt: { not: null } } });
    if (!debt) throw new Error(t("notFound"));
    if (debt.settleTransactionId) await reverseSettlement(tx, debt.settleTransactionId);
    await tx.debt.update({ where: { id: debt.id }, data: { settledAt: null, settleTransactionId: null } });
  });

  revalidatePath("/", "layout");
}

export async function deleteDebt(id: string) {
  const user = await requireUser();
  const t = await getTranslations("debts.errors");

  await prisma.$transaction(async (tx) => {
    const debt = await tx.debt.findFirst({ where: { id, userId: user.id } });
    if (!debt) throw new Error(t("notFound"));
    if (debt.settleTransactionId) await reverseSettlement(tx, debt.settleTransactionId);
    await tx.debt.delete({ where: { id: debt.id } });
  });

  revalidatePath("/", "layout");
}
