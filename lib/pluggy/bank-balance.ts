import type { PluggyAccount } from "./client";
import { pluggyToday } from "./statement";
import type { BankReviewRow } from "./sync-review";

type BankBalanceSnapshot = {
  accountingCents: number | null;
  availableCents: number | null;
  updatedAt: string | null;
};

export type PluggyBalanceComparison = {
  bank: (BankBalanceSnapshot & { day: string | null }) | null;
  local: { cents: number; day: string };
  status: "comparable" | "different_dates" | "unknown_date" | "no_bank_balance" | "local_future_entries";
  basis: "available" | null;
  differenceCents: number | null;
  scenario: {
    count: number;
    netCents: number;
    remainingCents: number;
    direction: "helps" | "worsens" | "neutral";
  } | null;
};

const MAX_BALANCE_CENTS = 99_999_999_999_999;

function record(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function cents(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const amount = Math.round(Math.abs(value) * 100);
  if (amount > MAX_BALANCE_CENTS) return null;
  return value < 0 && amount > 0 ? -amount : amount;
}

function isCalendarDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function balanceTimestamp(value: unknown, now: Date) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    !isCalendarDay(value.slice(0, 10))
  ) {
    return null;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date <= now ? date.toISOString() : null;
}

function safeCents(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && Math.abs(value) <= MAX_BALANCE_CENTS
    ? value
    : null;
}

export function readBankBalanceSnapshot(value: unknown, now = new Date()): BankBalanceSnapshot | null {
  const fields = record(value);
  const accountingCents = safeCents(fields?.accountingCents);
  const availableCents = safeCents(fields?.availableCents);
  if (availableCents === null && accountingCents === null) return null;
  return { accountingCents, availableCents, updatedAt: balanceTimestamp(fields?.updatedAt, now) };
}

export function providerBankBalance(account: PluggyAccount, now = new Date()): BankBalanceSnapshot | null {
  if (account.type !== "BANK" || account.currencyCode !== "BRL") return null;
  return readBankBalanceSnapshot(
    {
      availableCents: cents(account.balance),
      accountingCents: cents(record(account.bankData)?.closingBalance),
      updatedAt: account.updatedAt,
    },
    now,
  );
}

export function latestBankBalance(previous: BankBalanceSnapshot | undefined, next: BankBalanceSnapshot | null) {
  if (!next) return previous ?? null;
  if (previous?.availableCents != null && next.availableCents === null) return previous;
  if (previous?.updatedAt && (!next.updatedAt || previous.updatedAt > next.updatedAt)) return previous;
  return next;
}

function pendingScenario(
  rows: readonly Pick<BankReviewRow, "externalId" | "date" | "amountCents">[],
  day: string,
  differenceCents: number,
): PluggyBalanceComparison["scenario"] {
  const unique = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    if (!isCalendarDay(row.date) || row.date > day || !Number.isSafeInteger(row.amountCents) || !row.amountCents) {
      continue;
    }
    const existing = unique.get(row.externalId);
    if (existing && (existing.amountCents !== row.amountCents || existing.date !== row.date)) return null;
    unique.set(row.externalId, row);
  }
  if (!unique.size) return null;
  let netCents = 0;
  for (const row of unique.values()) {
    netCents += row.amountCents;
    if (!Number.isSafeInteger(netCents)) return null;
  }
  const remainingCents = differenceCents - netCents;
  if (!Number.isSafeInteger(remainingCents)) return null;
  const variation = Math.abs(remainingCents) - Math.abs(differenceCents);
  return {
    count: unique.size,
    netCents,
    remainingCents,
    direction: variation < 0 ? "helps" : variation > 0 ? "worsens" : "neutral",
  };
}

export function compareBankBalance({
  snapshot,
  local,
  futureEntries,
  pending,
}: {
  snapshot: BankBalanceSnapshot | null;
  local: { cents: number; day: string };
  futureEntries: boolean;
  pending: readonly BankReviewRow[];
}): PluggyBalanceComparison {
  const bank = snapshot
    ? { ...snapshot, day: snapshot.updatedAt ? pluggyToday(new Date(snapshot.updatedAt)) : null }
    : null;
  const noComparison = {
    bank,
    local,
    basis: bank?.availableCents == null ? null : ("available" as const),
    differenceCents: null,
    scenario: null,
  };
  if (bank?.availableCents == null) return { ...noComparison, status: "no_bank_balance" };
  if (!bank.day) return { ...noComparison, status: "unknown_date" };
  if (bank.day !== local.day) return { ...noComparison, status: "different_dates" };
  if (futureEntries) return { ...noComparison, status: "local_future_entries" };
  const differenceCents = bank.availableCents - local.cents;
  return {
    ...noComparison,
    status: "comparable",
    differenceCents,
    scenario: pendingScenario(pending, bank.day, differenceCents),
  };
}
