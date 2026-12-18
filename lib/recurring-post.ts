import { isoDay, parseDay } from "@/lib/dates";
import type { PrismaClient } from "@/lib/generated/prisma/client";
import { incrementAccountBalances, transferEntries } from "@/lib/ledger-write";
import { pendingOccurrences, type RecurrenceRule } from "@/lib/recurrence-math";
import type { IntervalUnit } from "@/lib/subscription-schedule";

type Db = Pick<PrismaClient, "$transaction" | "recurringEntry">;

export interface PostableEntry {
  id: string;
  description: string;
  kind: string;
  accountId: string;
  toAccountId?: string | null;
  categoryId: string | null;
  merchantId: string | null;
}

export interface RuleRow {
  frequency: string;
  anchorDay: number;
  startDate: Date;
  endDate: Date | null;
  maxOccurrences: number | null;
  resumeOn: Date | null;
}

export const MAX_AUTO_POSTS = 120;

export function toRule(row: RuleRow): RecurrenceRule {
  return {
    frequency: row.frequency as IntervalUnit,
    anchorDay: row.anchorDay,
    startDate: isoDay(row.startDate),
    endDate: row.endDate ? isoDay(row.endDate) : null,
    maxOccurrences: row.maxOccurrences,
    resumeOn: row.resumeOn ? isoDay(row.resumeOn) : null,
  };
}

export function isUniqueViolation(error: unknown) {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
}

export async function postOccurrence(
  db: Pick<PrismaClient, "$transaction">,
  userId: string,
  entry: PostableEntry,
  dueDate: string,
  amount: number,
  date: string,
) {
  const signed = entry.kind === "ENTRADA" ? amount : -amount;
  try {
    await db.$transaction(async (tx) => {
      if (entry.kind === "MOVIMENTACAO") {
        if (!entry.toAccountId || entry.toAccountId === entry.accountId) throw new Error("Invalid recurring transfer");
        const { outgoing, incoming } = transferEntries(
          userId,
          { id: entry.accountId, name: entry.description },
          { id: entry.toAccountId, name: entry.description },
          parseDay(date),
          amount,
          entry.description,
        );
        const sent = await tx.transaction.create({ data: outgoing, select: { id: true } });
        await tx.transaction.create({ data: incoming, select: { id: true } });
        await tx.recurringOccurrence.create({
          data: {
            userId,
            entryId: entry.id,
            dueDate: parseDay(dueDate),
            status: "POSTED",
            amount,
            transactionId: sent.id,
          },
        });
        await incrementAccountBalances(
          tx,
          new Map([
            [entry.accountId, -amount],
            [entry.toAccountId, amount],
          ]),
        );
        return;
      }
      const transaction = await tx.transaction.create({
        data: {
          userId,
          accountId: entry.accountId,
          categoryId: entry.categoryId,
          merchantId: entry.merchantId,
          description: entry.description,
          amount: signed,
          date: parseDay(date),
          kind: entry.kind === "ENTRADA" ? "ENTRADA" : "SAIDA",
        },
        select: { id: true },
      });
      await tx.recurringOccurrence.create({
        data: {
          userId,
          entryId: entry.id,
          dueDate: parseDay(dueDate),
          status: "POSTED",
          amount,
          transactionId: transaction.id,
        },
      });
      await tx.bankAccount.update({ where: { id: entry.accountId }, data: { balance: { increment: signed } } });
    });
    return true;
  } catch (error) {
    if (isUniqueViolation(error)) return false;
    throw error;
  }
}

export async function postDueOccurrences(db: Db, userId: string, today: string, cap = MAX_AUTO_POSTS) {
  const entries = await db.recurringEntry.findMany({
    where: {
      userId,
      mode: "AUTO",
      endedAt: null,
      startDate: { lte: parseDay(today) },
      account: { userId, archivedAt: null },
      OR: [{ kind: { not: "MOVIMENTACAO" } }, { toAccount: { is: { userId, archivedAt: null } } }],
    },
    select: {
      id: true,
      description: true,
      amount: true,
      kind: true,
      accountId: true,
      toAccountId: true,
      categoryId: true,
      merchantId: true,
      frequency: true,
      anchorDay: true,
      startDate: true,
      endDate: true,
      maxOccurrences: true,
      resumeOn: true,
      occurrences: { select: { dueDate: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  let posted = 0;
  for (const entry of entries) {
    if (posted >= cap) break;
    const rule = toRule(entry);
    const resolved = new Set(entry.occurrences.map(({ dueDate }) => isoDay(dueDate)));
    const amount = entry.amount.toNumber();
    for (const date of pendingOccurrences(rule, resolved, rule.startDate, today, cap - posted)) {
      if (await postOccurrence(db, userId, entry, date, amount, date)) posted++;
    }
  }
  return posted;
}
