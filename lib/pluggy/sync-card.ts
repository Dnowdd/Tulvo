import "server-only";

import { createHash } from "node:crypto";
import { isoDay, parseDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { type CardReviewRow } from "./sync-review";

const DAY = 86_400_000;

type Expense = { id: string; description: string; date: Date; amount: Prisma.Decimal };

export function isCardReviewMatch(row: CardReviewRow, expense: Expense) {
  return (
    row.amountCents === Math.round(expense.amount.toNumber() * 100) &&
    Math.abs(Date.parse(row.date) - expense.date.getTime()) <= 3 * DAY
  );
}

export function cardReviewEntry(row: CardReviewRow, available: Expense[]) {
  return {
    externalId: row.externalId,
    version: cardReviewVersion(row),
    description: row.description,
    date: row.date,
    amount: row.amountCents / 100,
    candidates: available
      .filter((expense) => isCardReviewMatch(row, expense))
      .slice(0, 8)
      .map(({ id, date, description }) => ({ id, date: isoDay(date), description })),
  };
}

export function cardReviewVersion(row: CardReviewRow) {
  return createHash("sha256")
    .update(JSON.stringify([row.externalId, row.date, row.amountCents, row.description]))
    .digest("base64url");
}

export async function getCardReviewCandidates(
  tx: Prisma.TransactionClient,
  userId: string,
  cardId: string,
  rows: CardReviewRow[],
) {
  if (!rows.length) return [];
  const dates = rows.map(({ date }) => parseDay(date).getTime());

  return tx.cardExpense.findMany({
    where: {
      userId,
      cardId,
      date: { gte: new Date(Math.min(...dates) - 3 * DAY), lte: new Date(Math.max(...dates) + 3 * DAY) },
    },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    select: { id: true, description: true, date: true, amount: true },
  });
}
