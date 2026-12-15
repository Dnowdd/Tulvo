import { isoDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { cardSourceVersion } from "./sync-card";
import { undoHash, type PluggyUndoEntry, type PluggyUndoInspection, type PluggyUndoRowReason } from "./sync-undo";

function inRun(date: Date, run: { startedAt: Date; finishedAt: Date }) {
  return date >= run.startedAt && date <= run.finishedAt;
}

export async function inspectCardUndo(
  tx: Prisma.TransactionClient,
  userId: string,
  cardId: string,
  entries: PluggyUndoEntry[],
  run: { startedAt: Date; finishedAt: Date },
) {
  const card = await tx.creditCard.findFirst({
    where: { id: cardId, userId, archivedAt: null },
    select: {
      expenses: {
        where: { id: { in: entries.map(({ id }) => id) }, userId },
        select: {
          id: true,
          date: true,
          description: true,
          amount: true,
          createdAt: true,
          updatedAt: true,
          paidAt: true,
          subscriptionCharge: { select: { id: true } },
          _count: { select: { adjustments: true } },
          pluggyTransaction: { select: { externalId: true, sourceVersion: true, sourcePluggyId: true } },
        },
      },
    },
  });
  const expenses = new Map(card?.expenses.map((expense) => [expense.id, expense]));
  const inspected = new Map<string, PluggyUndoInspection>();
  for (const entry of entries) {
    const expense = expenses.get(entry.id);
    if (!expense) {
      inspected.set(entry.key, { reason: "missing", state: "missing" });
      continue;
    }

    const amountCents = expense.amount.times(100).toNumber();
    const description = expense.description.replace(/\s+/g, " ").trim();
    const date = isoDay(expense.date);
    const identity = expense.pluggyTransaction;
    let reason: PluggyUndoRowReason | null = null;
    if (identity?.externalId !== entry.externalId || identity.sourceVersion !== cardSourceVersion(entry)) {
      reason = "identity_changed";
    } else if (entry.status === "created") {
      if (expense.paidAt) reason = "paid";
      else if (expense.subscriptionCharge || expense._count.adjustments) reason = "dependent";
      else if (
        !inRun(expense.createdAt, run) ||
        !inRun(expense.updatedAt, run) ||
        description !== entry.description ||
        date !== entry.date ||
        amountCents !== entry.amountCents
      ) {
        reason = "changed";
      }
    }
    const state = undoHash([
      expense.id,
      expense.createdAt,
      expense.updatedAt,
      expense.paidAt,
      expense.subscriptionCharge?.id,
      expense._count.adjustments,
      identity?.externalId,
      identity?.sourceVersion,
      identity?.sourcePluggyId,
      description,
      date,
      amountCents,
    ]);
    inspected.set(entry.key, { reason, state });
  }
  return inspected;
}

export async function applyCardUndo(
  tx: Prisma.TransactionClient,
  userId: string,
  cardId: string,
  entries: PluggyUndoEntry[],
) {
  if (!entries.length) return;
  const detached = await tx.pluggyCardTransaction.updateMany({
    where: {
      creditCardId: cardId,
      creditCard: { is: { userId, archivedAt: null } },
      OR: entries.map((entry) => ({
        externalId: entry.externalId,
        sourceVersion: cardSourceVersion(entry),
        cardExpenseId: entry.id,
      })),
    },
    data: { cardExpenseId: null },
  });
  if (detached.count !== entries.length) throw new Error("Card identity changed");

  const removeIds = entries.filter(({ status }) => status === "created").map(({ id }) => id);
  if (!removeIds.length) return;
  const removed = await tx.cardExpense.deleteMany({
    where: {
      id: { in: removeIds },
      userId,
      cardId,
      paidAt: null,
      subscriptionCharge: { is: null },
      adjustments: { none: {} },
    },
  });
  if (removed.count !== removeIds.length) throw new Error("Card purchase changed");
}
