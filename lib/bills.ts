import "server-only";
import { cache } from "react";
import { isoDay, todayUtc } from "@/lib/dates";
import { merchantSelect, toMerchantDTO } from "@/lib/merchants/data";
import type { MerchantDTO } from "@/lib/merchants/types";
import { prisma } from "@/lib/prisma";
import {
  addDays,
  billBucket,
  billTotals,
  lastOccurrence,
  nextOccurrence,
  pendingOccurrences,
  type BillBucket,
} from "@/lib/recurrence-math";
import { postDueOccurrences, toRule } from "@/lib/recurring-post";
import { daysBetween, type IntervalUnit } from "@/lib/subscription-schedule";

export type BillKind = "ENTRADA" | "SAIDA" | "MOVIMENTACAO";
export type BillMode = "AUTO" | "CONFIRM";

export interface BillOccurrenceDTO {
  key: string;
  entryId: string;
  date: string;
  daysUntil: number;
  bucket: BillBucket;
  description: string;
  amount: number;
  kind: BillKind;
  mode: BillMode;
  accountName: string;
  toAccountName: string | null;
  categoryName: string | null;
  categoryHue: number | null;
  merchant: MerchantDTO | null;
}

export interface RecurringEntryDTO {
  id: string;
  description: string;
  amount: number;
  kind: BillKind;
  mode: BillMode;
  accountId: string;
  accountName: string;
  toAccountId: string | null;
  toAccountName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  categoryHue: number | null;
  merchant: MerchantDTO | null;
  frequency: IntervalUnit;
  anchorDay: number;
  startDate: string;
  endDate: string | null;
  maxOccurrences: number | null;
  ended: boolean;
  stopped: boolean;
  nextDate: string | null;
  postedCount: number;
}

export interface BillTotals {
  pay: number;
  receive: number;
  count: number;
}

export interface BillsData {
  today: string;
  horizon: string;
  occurrences: BillOccurrenceDTO[];
  totals: Record<BillBucket, BillTotals>;
  entries: RecurringEntryDTO[];
}

export const BILLS_HORIZON_DAYS = 45;
const MAX_PER_ENTRY = 24;

export function billsToday() {
  return isoDay(todayUtc());
}

export const materializeRecurring = cache(async (userId: string) => {
  try {
    return await postDueOccurrences(prisma, userId, billsToday());
  } catch (error) {
    console.error("Recurring posting failed", error);
    return 0;
  }
});

function totalsOf(items: BillOccurrenceDTO[]): BillTotals {
  const totals = billTotals(items.map(({ kind, amount }) => ({ kind, amountCents: Math.round(amount * 100) })));
  return { pay: totals.payCents / 100, receive: totals.receiveCents / 100, count: items.length };
}

export const getBills = cache(async (userId: string): Promise<BillsData> => {
  await materializeRecurring(userId);
  const today = billsToday();
  const horizon = addDays(today, BILLS_HORIZON_DAYS);
  const rows = await prisma.recurringEntry.findMany({
    where: { userId },
    orderBy: [{ endedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
    include: {
      account: { select: { name: true, archivedAt: true } },
      toAccount: { select: { name: true, archivedAt: true } },
      category: { select: { name: true, hue: true } },
      merchant: { select: merchantSelect },
      occurrences: { select: { dueDate: true, status: true } },
    },
  });

  const occurrences: BillOccurrenceDTO[] = [];
  const entries: RecurringEntryDTO[] = [];
  for (const row of rows) {
    const rule = toRule(row);
    const resolved = new Set(row.occurrences.map(({ dueDate }) => isoDay(dueDate)));
    const transfer = row.kind === "MOVIMENTACAO";
    const active =
      !row.endedAt && !row.account.archivedAt && (!transfer || Boolean(row.toAccount && !row.toAccount.archivedAt));
    const merchant = toMerchantDTO(row.merchant);
    const base = {
      description: row.description,
      amount: row.amount.toNumber(),
      kind: transfer ? ("MOVIMENTACAO" as const) : row.kind === "ENTRADA" ? ("ENTRADA" as const) : ("SAIDA" as const),
      mode: row.mode,
      accountName: row.account.name,
      toAccountName: transfer ? (row.toAccount?.name ?? null) : null,
      categoryName: row.category?.name ?? null,
      categoryHue: row.category?.hue ?? null,
      merchant,
    };
    const pending = active ? pendingOccurrences(rule, resolved, rule.startDate, horizon, MAX_PER_ENTRY) : [];
    for (const date of pending) {
      occurrences.push({
        ...base,
        key: `${row.id}:${date}`,
        entryId: row.id,
        date,
        daysUntil: daysBetween(today, date),
        bucket: billBucket(date, today),
      });
    }
    const last = lastOccurrence(rule);
    entries.push({
      ...base,
      id: row.id,
      accountId: row.accountId,
      toAccountId: transfer ? row.toAccountId : null,
      categoryId: row.categoryId,
      frequency: rule.frequency,
      anchorDay: row.anchorDay,
      startDate: rule.startDate,
      endDate: rule.endDate,
      maxOccurrences: row.maxOccurrences,
      ended: Boolean(row.endedAt) || Boolean(last && last < today && pending.length === 0),
      stopped: Boolean(row.endedAt),
      nextDate: active ? (pending[0] ?? nextOccurrence(rule, today, resolved)) : null,
      postedCount: row.occurrences.filter(({ status }) => status === "POSTED").length,
    });
  }

  occurrences.sort((a, b) => a.date.localeCompare(b.date) || a.description.localeCompare(b.description));
  const byBucket = (bucket: BillBucket) => occurrences.filter((item) => item.bucket === bucket);
  return {
    today,
    horizon,
    occurrences,
    totals: {
      overdue: totalsOf(byBucket("overdue")),
      today: totalsOf(byBucket("today")),
      week: totalsOf(byBucket("week")),
      later: totalsOf(byBucket("later")),
    },
    entries,
  };
});

export async function getUpcomingBills(userId: string, limit = 4) {
  const data = await getBills(userId);
  const soon = data.occurrences.filter((item) => item.bucket !== "later");
  const dueThisWeek = data.totals.overdue.pay + data.totals.today.pay + data.totals.week.pay;
  const incomingThisWeek = data.totals.overdue.receive + data.totals.today.receive + data.totals.week.receive;
  return {
    items: (soon.length ? soon : data.occurrences).slice(0, limit),
    remaining: Math.max(0, (soon.length ? soon.length : data.occurrences.length) - limit),
    dueThisWeek,
    incomingThisWeek,
    overdueCount: data.totals.overdue.count,
    hasEntries: data.entries.length > 0,
  };
}
