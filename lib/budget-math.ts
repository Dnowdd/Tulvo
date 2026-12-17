export type BudgetStatus = "ok" | "warning" | "over";

export const BUDGET_WARNING_PCT = 80;

export interface YearMonth {
  y: number;
  m: number;
}

export interface BudgetProgress {
  spent: number;
  limit: number;
  pct: number;
  remaining: number;
  status: BudgetStatus;
}

const cents = (value: number) => Math.round(value * 100) / 100;

export function budgetStatus(spent: number, limit: number): BudgetStatus {
  if (limit <= 0) return spent > 0 ? "over" : "ok";
  const spentCents = Math.round(spent * 100);
  const limitCents = Math.round(limit * 100);
  if (spentCents >= limitCents) return "over";
  if (spentCents * 100 >= limitCents * BUDGET_WARNING_PCT) return "warning";
  return "ok";
}

export function budgetProgress(spent: number, limit: number): BudgetProgress {
  const safeSpent = Math.max(cents(spent), 0);
  return {
    spent: safeSpent,
    limit,
    pct: limit > 0 ? (safeSpent / limit) * 100 : safeSpent > 0 ? 100 : 0,
    remaining: cents(limit - safeSpent),
    status: budgetStatus(safeSpent, limit),
  };
}

export function monthOf(date: Date): YearMonth {
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() };
}

export function monthKey({ y, m }: YearMonth) {
  return `${y}-${String(m + 1).padStart(2, "0")}`;
}

export function parseMonthKey(value: string | null | undefined, fallback: YearMonth): YearMonth {
  const match = value?.match(/^(\d{4})-(\d{2})$/);
  if (!match) return fallback;
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  if (y < 2000 || y > 2999 || m < 0 || m > 11) return fallback;
  return { y, m };
}

export function shiftMonth({ y, m }: YearMonth, delta: number): YearMonth {
  const date = new Date(Date.UTC(y, m + delta, 1));
  return monthOf(date);
}

export function compareMonths(a: YearMonth, b: YearMonth) {
  return a.y * 12 + a.m - (b.y * 12 + b.m);
}

export function monthBounds({ y, m }: YearMonth) {
  return { start: new Date(Date.UTC(y, m, 1)), end: new Date(Date.UTC(y, m + 1, 1)) };
}

export function isInMonth(date: Date, month: YearMonth) {
  const { start, end } = monthBounds(month);
  return date.getTime() >= start.getTime() && date.getTime() < end.getTime();
}

export function rankByPressure<T extends { pct: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.pct - a.pct);
}
