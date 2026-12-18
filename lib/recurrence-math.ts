import { addInterval, daysBetween, type IntervalUnit } from "./subscription-schedule";

export interface RecurrenceRule {
  frequency: IntervalUnit;
  anchorDay: number;
  startDate: string;
  endDate: string | null;
  maxOccurrences: number | null;
  resumeOn?: string | null;
}

export type BillBucket = "overdue" | "today" | "week" | "later";

const MAX_SCAN = 2_000;

function shiftDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekday(iso: string) {
  return new Date(`${iso}T00:00:00.000Z`).getUTCDay();
}

function monthsBetween(from: string, to: string) {
  const [fy, fm] = [Number(from.slice(0, 4)), Number(from.slice(5, 7))];
  const [ty, tm] = [Number(to.slice(0, 4)), Number(to.slice(5, 7))];
  return (ty - fy) * 12 + (tm - fm);
}

export function isValidRule(rule: RecurrenceRule) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rule.startDate)) return false;
  if (rule.frequency === "WEEK") return Number.isInteger(rule.anchorDay) && rule.anchorDay >= 0 && rule.anchorDay <= 6;
  return Number.isInteger(rule.anchorDay) && rule.anchorDay >= 1 && rule.anchorDay <= 31;
}

export function firstOccurrence(rule: RecurrenceRule) {
  const { frequency, anchorDay, startDate } = rule;
  if (frequency === "WEEK") return shiftDays(startDate, (anchorDay - weekday(startDate) + 7) % 7);
  const candidate = addInterval(startDate, frequency, 0, anchorDay);
  return candidate >= startDate ? candidate : addInterval(startDate, frequency, 1, anchorDay);
}

export function nthOccurrence(rule: RecurrenceRule, index: number, first = firstOccurrence(rule)) {
  if (rule.frequency === "WEEK") return shiftDays(first, 7 * index);
  return addInterval(first, rule.frequency, index, rule.anchorDay);
}

function startIndex(rule: RecurrenceRule, first: string, from: string) {
  if (from <= first) return 0;
  if (rule.frequency === "WEEK") return Math.floor(daysBetween(first, from) / 7);
  const months = monthsBetween(first, from);
  return Math.max(0, (rule.frequency === "MONTH" ? months : Math.floor(months / 12)) - 1);
}

export function occurrencesBetween(rule: RecurrenceRule, from: string, to: string, limit = 400) {
  if (!isValidRule(rule) || to < from) return [];
  const first = firstOccurrence(rule);
  const floor = rule.resumeOn && rule.resumeOn > from ? rule.resumeOn : from;
  const dates: string[] = [];
  for (let index = startIndex(rule, first, floor), scanned = 0; scanned < MAX_SCAN; index++, scanned++) {
    if (rule.maxOccurrences != null && index >= rule.maxOccurrences) break;
    const date = nthOccurrence(rule, index, first);
    if (date > to || (rule.endDate && date > rule.endDate)) break;
    if (date >= floor) dates.push(date);
    if (dates.length >= limit) break;
  }
  return dates;
}

export function nextOccurrence(rule: RecurrenceRule, from: string, resolved: ReadonlySet<string> = new Set()) {
  const horizon = rule.frequency === "YEAR" ? 366 * 4 + 1 : rule.frequency === "MONTH" ? 400 : 120;
  return occurrencesBetween(rule, from, shiftDays(from, horizon), 64).find((date) => !resolved.has(date)) ?? null;
}

export function lastOccurrence(rule: RecurrenceRule) {
  if (rule.maxOccurrences != null) {
    const last = nthOccurrence(rule, rule.maxOccurrences - 1);
    return rule.endDate && rule.endDate < last ? rule.endDate : last;
  }
  return rule.endDate;
}

export function pendingOccurrences(
  rule: RecurrenceRule,
  resolved: ReadonlySet<string>,
  from: string,
  to: string,
  limit = 400,
) {
  return occurrencesBetween(rule, from, to, limit + resolved.size)
    .filter((date) => !resolved.has(date))
    .slice(0, limit);
}

export function billBucket(date: string, today: string, weekDays = 7): BillBucket {
  if (date < today) return "overdue";
  if (date === today) return "today";
  return daysBetween(today, date) <= weekDays ? "week" : "later";
}

export function addDays(iso: string, days: number) {
  return shiftDays(iso, days);
}

export interface BillAmount {
  kind: "ENTRADA" | "SAIDA" | "MOVIMENTACAO";
  amountCents: number;
}

export function billTotals(items: readonly BillAmount[]) {
  let payCents = 0;
  let receiveCents = 0;
  for (const item of items) {
    if (item.kind === "SAIDA") payCents += item.amountCents;
    else if (item.kind === "ENTRADA") receiveCents += item.amountCents;
  }
  return { payCents, receiveCents, netCents: receiveCents - payCents };
}
