import { createHash } from "node:crypto";
import { normalizeText } from "./merchants/match";
import { addInterval, daysBetween, type IntervalUnit } from "./subscription-schedule";

export type SubscriptionRecurrenceRow = {
  id: string;
  sourceKind: "bank" | "card";
  sourceId: string;
  sourceName: string;
  merchantId: string | null;
  merchantName: string | null;
  categoryId: string | null;
  description: string;
  day: string;
  amountCents: number;
  isInstallment?: boolean;
  isTransfer?: boolean;
  isPayment?: boolean;
  subscriptionId?: string | null;
};

export type RecurrenceSuggestion = {
  id: string;
  sourceKind: SubscriptionRecurrenceRow["sourceKind"];
  sourceId: string;
  sourceName: string;
  merchantId: string | null;
  categoryId: string | null;
  name: string;
  intervalUnit: IntervalUnit;
  intervalCount: number;
  billingDay: number;
  estimatedNextDay: string;
  amountCents: number;
  previousAmountCents: number | null;
  charges: { id: string; day: string; amountCents: number }[];
};

type Charge = SubscriptionRecurrenceRow & { name: string; descriptionKey: string };
type Schedule = { intervalUnit: IntervalUnit; billingDay: number; estimatedNextDay: string };

const YEARLY_HISTORY_DAYS = 1_120;
const MONTHLY_HISTORY_DAYS = 210;
const WEEKLY_HISTORY_DAYS = 70;
const MAX_CENTS = 99_999_999_999_999;
const TRAILING_REFERENCE =
  /\s+(?:[-–|]\s*)?(?:aut(?:oriza[cç][aã]o)?|nsu|ref(?:er[eê]ncia)?|doc)\.?\s*[:#]?\s*[a-z]*\d[a-z\d]{4,}$/iu;
const INSTALLMENT = /(?:^|[\s(])\d{1,2}\s*(?:\/|\bde\b|\bof\b)\s*\d{1,2}(?=[)\s]|$)/i;
const INELIGIBLE =
  /(?:^\b(?:pix(?: enviado| recebido| transferencia)?|ted|doc|transf\w*|transfer\w*|estorno|reembolso|refund|saque|withdrawal|ajuste)\b|\b(?:pag(?:amento)?|pgto|pgt)\b.{0,32}\b(?:fatura|cartao)\b|\bfatura\b.{0,24}\b(?:pagamento|paga)\b|\b(?:credit card payment|card payment|bill payment|parcelad[ao]|parcelamento|installments?)\b|\bparcela\s+\d+\b)/;
const GENERIC =
  /^(?:compra|compra cartao|compra no cartao|pagamento|debito|debito automatico|cartao|fatura|payment|purchase|card purchase|automatic debit|direct debit|deposito|boleto|pagamento boleto)$/;

function isCivilDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function dayOfMonth(date: string) {
  return Number(date.slice(8, 10));
}

function monthIndex(date: string) {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
}

function cleanDescription(description: string) {
  return description
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .trim()
    .replace(TRAILING_REFERENCE, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function recurrenceDescriptionKey(description: string) {
  return normalizeText(cleanDescription(description));
}

function normalizeCharge(row: SubscriptionRecurrenceRow): Charge | null {
  if (
    !row.id ||
    !row.sourceId ||
    !Number.isSafeInteger(row.amountCents) ||
    row.amountCents <= 0 ||
    row.amountCents > MAX_CENTS ||
    row.description.length > 300
  )
    return null;

  const name = cleanDescription(row.description);
  const descriptionKey = normalizeText(name);
  if (
    !/[a-z]{3}/.test(descriptionKey) ||
    GENERIC.test(descriptionKey) ||
    INELIGIBLE.test(descriptionKey) ||
    INSTALLMENT.test(name)
  )
    return null;

  return { ...row, name, descriptionKey };
}

function calendarSchedule(rows: Charge[], unit: "MONTH" | "YEAR"): Schedule | null {
  if (rows.length < 3) return null;
  const firstMonth = monthIndex(rows[0].day);
  const monthsBetweenCharges = unit === "MONTH" ? 1 : 12;
  if (!rows.every(({ day }, index) => monthIndex(day) === firstMonth + index * monthsBetweenCharges)) return null;
  const latest = rows[rows.length - 1].day;
  const anchor = dayOfMonth(latest);
  let billingDay = 0;
  let minError = Infinity;
  for (let candidate = 1; candidate <= 31; candidate++) {
    const errors = rows.map(({ day }) => Math.abs(daysBetween(addInterval(day, "MONTH", 0, candidate), day)));
    if (errors.some((error) => error > 3)) continue;
    const total = errors.reduce((sum, error) => sum + error, 0);
    if (total < minError || (total === minError && Math.abs(candidate - anchor) < Math.abs(billingDay - anchor))) {
      billingDay = candidate;
      minError = total;
    }
  }

  return billingDay && minError <= rows.length * 1.5
    ? { intervalUnit: unit, billingDay, estimatedNextDay: addInterval(latest, unit, 1, billingDay) }
    : null;
}

function weeklySchedule(rows: Charge[]): Schedule | null {
  if (rows.length < 4) return null;
  const first = rows[0].day;
  const offsets = rows.map(({ day }, index) => daysBetween(first, day) - index * 7);
  const ordered = [...offsets].sort((a, b) => a - b);
  const anchor = ordered[Math.floor(ordered.length / 2)];
  if (offsets.some((offset) => Math.abs(offset - anchor) > 1)) return null;
  const date = new Date(`${first}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + anchor);
  const estimatedNextDay = addInterval(date.toISOString().slice(0, 10), "WEEK", rows.length, 1);
  return { intervalUnit: "WEEK", billingDay: dayOfMonth(estimatedNextDay), estimatedNextDay };
}

function priceChanges(rows: Charge[]) {
  const runs: { cents: number; count: number }[] = [];
  for (const { amountCents } of rows) {
    const run = runs[runs.length - 1];
    if (run?.cents === amountCents) run.count++;
    else runs.push({ cents: amountCents, count: 1 });
  }
  const current = runs[runs.length - 1];
  const previous = runs[0];
  if (runs.length > 2) return null;
  if (runs.length === 2) {
    const lower = Math.min(previous.cents, current.cents);
    const higher = Math.max(previous.cents, current.cents);
    const maxChange = previous.count > 1 && current.count > 1 ? 1.6 : 1.35;
    if (higher > lower * maxChange) return null;
  }
  return { amountCents: current.cents, previousAmountCents: runs.length === 2 ? previous.cents : null };
}

function singleValue(values: (string | null)[]) {
  const known = new Set(values.filter((value): value is string => Boolean(value)));
  return known.size === 1 ? [...known][0] : null;
}

function scheduleSuggestion(
  key: string,
  rows: Charge[],
  today: string,
  blockedAt: string | undefined,
): RecurrenceSuggestion | null {
  const ordered = rows.sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id));
  const weeklyRows = ordered.filter(({ day }) => daysBetween(day, today) <= WEEKLY_HISTORY_DAYS);
  const monthlyRows = ordered.filter(({ day }) => daysBetween(day, today) <= MONTHLY_HISTORY_DAYS);
  const weekly = weeklySchedule(weeklyRows);
  const monthly = calendarSchedule(monthlyRows, "MONTH");
  const yearly = calendarSchedule(ordered, "YEAR");
  const options = [
    { schedule: weekly, series: weeklyRows, horizon: WEEKLY_HISTORY_DAYS },
    { schedule: monthly, series: monthlyRows, horizon: MONTHLY_HISTORY_DAYS },
    { schedule: yearly, series: ordered, horizon: YEARLY_HISTORY_DAYS },
  ].filter(({ schedule }) => schedule !== null);
  if (options.length !== 1) return null;
  const { schedule, series, horizon } = options[0];
  if (!schedule || schedule.estimatedNextDay < today || (blockedAt && daysBetween(blockedAt, today) <= horizon))
    return null;

  const price = priceChanges(series);
  const latest = series[series.length - 1];
  const merchantIds = series.map(({ merchantId }) => merchantId);
  const merchantId = singleValue(merchantIds);
  if (!price || (!merchantId && merchantIds.some(Boolean))) return null;
  const merchantName = series.findLast(({ merchantName }) => merchantName)?.merchantName;
  const cleanedMerchant = merchantName && cleanDescription(merchantName);
  const name =
    cleanedMerchant && normalizeText(cleanedMerchant) === latest.descriptionKey ? cleanedMerchant : latest.name;
  return {
    id: createHash("sha256").update(key).digest("base64url"),
    sourceKind: latest.sourceKind,
    sourceId: latest.sourceId,
    sourceName: latest.sourceName,
    merchantId,
    categoryId: singleValue(series.map(({ categoryId }) => categoryId)),
    name: name.slice(0, 100),
    ...schedule,
    intervalCount: 1,
    ...price,
    charges: series.slice(-6).map(({ id, day, amountCents }) => ({ id, day, amountCents })),
  };
}

export function findSubscriptionRecurrences(rows: readonly SubscriptionRecurrenceRow[], today: string) {
  if (!isCivilDay(today)) return [];

  const byId = new Map<string, { fingerprint: string; key: string | null; charge: Charge | null }>();
  const blocked = new Map<string, string>();
  const block = (key: string, day: string) => {
    const previous = blocked.get(key);
    if (!previous || previous < day) blocked.set(key, day);
  };
  for (const row of rows) {
    if (!isCivilDay(row.day) || row.day > today || daysBetween(row.day, today) > YEARLY_HISTORY_DAYS) continue;
    const id = JSON.stringify([row.sourceKind, row.sourceId, row.id]);
    const charge = normalizeCharge(row);
    const key = charge && JSON.stringify([charge.sourceKind, charge.sourceId, charge.descriptionKey]);
    const excluded = Boolean(row.isInstallment || row.isPayment || row.isTransfer || row.subscriptionId);
    const fingerprint = JSON.stringify(
      charge && [key, charge.day, charge.amountCents, charge.merchantId, charge.categoryId, excluded],
    );
    const previous = byId.get(id);
    if (previous && previous.fingerprint !== fingerprint) {
      const prevDay = previous.charge?.day;
      const conflictingDay = prevDay && prevDay > row.day ? prevDay : row.day;
      if (previous.key) block(previous.key, conflictingDay);
      if (key) block(key, conflictingDay);
    }
    if (excluded && key) block(key, row.day);
    if (!previous) byId.set(id, { fingerprint, key, charge });
  }

  const groups = new Map<string, Charge[]>();
  for (const { key, charge } of byId.values()) {
    if (!charge || !key) continue;
    const group = groups.get(key);
    if (group) group.push(charge);
    else groups.set(key, [charge]);
  }

  const suggestions: RecurrenceSuggestion[] = [];
  for (const [key, group] of groups) {
    const suggestion = scheduleSuggestion(key, group, today, blocked.get(key));
    if (suggestion) suggestions.push(suggestion);
  }
  return suggestions.sort((a, b) => a.estimatedNextDay.localeCompare(b.estimatedNextDay) || a.id.localeCompare(b.id));
}
