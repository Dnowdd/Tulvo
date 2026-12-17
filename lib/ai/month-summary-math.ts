export const SUMMARY_REGENERATE_COOLDOWN_MS = 60_000;
export const SUMMARY_LIMITS = { categories: 8, changes: 3, unusual: 3, largest: 3, suggestions: 2, text: 600 } as const;
export const UNUSUAL_MIN_AMOUNT = 100;
export const UNUSUAL_RATIO = 2.5;
export const UNUSUAL_MIN_HISTORY = 3;

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function monthOfDay(day: string) {
  return day.slice(0, 7);
}

export function shiftMonthKey(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthDays(month: string) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}`, days: last };
}

export function resolveSummaryMonth(requested: string | null | undefined, today: string) {
  const current = monthOfDay(today);
  if (!requested || !MONTH.test(requested)) return current;
  if (requested > current || requested < "2000-01") return current;
  return requested;
}

export function summaryMonthOptions(today: string) {
  const current = monthOfDay(today);
  return [current, shiftMonthKey(current, -1)] as const;
}

export function summaryCacheKey(userId: string, month: string) {
  if (!userId) throw new Error("A summary needs a user.");
  if (!MONTH.test(month)) throw new Error(`Invalid summary month "${month}".`);
  return { userId_month: { userId, month } };
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export function fingerprintOf(parts: unknown) {
  let hash = 0x811c9dc5;
  const text = stable(parts);
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `v1:${hash.toString(16).padStart(8, "0")}`;
}

export function canRegenerate(updatedAt: Date | null | undefined, now: Date) {
  return !updatedAt || now.getTime() - updatedAt.getTime() >= SUMMARY_REGENERATE_COOLDOWN_MS;
}

export function summaryState(
  summary: { fingerprint: string; locale: string } | null,
  fingerprint: string,
  locale: string,
) {
  if (!summary) return { cached: false, dataChanged: false, languageChanged: false };
  return { cached: true, dataChanged: summary.fingerprint !== fingerprint, languageChanged: summary.locale !== locale };
}

export interface FactRow {
  date: string;
  amount: number;
  description: string;
  categoryId: string | null;
  category: string | null;
  merchant: string | null;
}

export interface CategoryFact {
  categoryId: string | null;
  name: string | null;
  total: number;
  previous: number;
  change: number;
}

export interface MonthFacts {
  month: string;
  previousMonth: string;
  inProgress: boolean;
  daysCovered: number;
  daysInMonth: number;
  spending: { total: number; previous: number; change: number; changePct: number | null; count: number };
  income: { total: number; previous: number };
  categories: CategoryFact[];
  biggestChanges: CategoryFact[];
  budgets: { category: string; categoryId: string; limit: number; spent: number; pct: number; status: string }[];
  unusual: {
    date: string;
    description: string;
    category: string | null;
    amount: number;
    typical: number;
    ratio: number;
  }[];
  largest: { date: string; description: string; category: string | null; amount: number }[];
  truncated: boolean;
}

const round = (value: number) => Math.round(value * 100) / 100;
const sum = (rows: readonly { amount: number }[]) => round(rows.reduce((total, row) => total + row.amount, 0));
const clip = (value: string, size = 80) => (value.length > size ? `${value.slice(0, size)}…` : value);

export function buildMonthFacts(input: {
  month: string;
  today: string;
  rows: readonly FactRow[];
  income: { total: number; previous: number };
  budgets: MonthFacts["budgets"];
  truncated: boolean;
}): MonthFacts {
  const { month, today } = input;
  const previousMonth = shiftMonthKey(month, -1);
  const historyStart = shiftMonthKey(month, -3);
  const current = input.rows.filter((row) => monthOfDay(row.date) === month);
  const previous = input.rows.filter((row) => monthOfDay(row.date) === previousMonth);
  const history = input.rows.filter((row) => monthOfDay(row.date) >= historyStart && monthOfDay(row.date) < month);
  const { days } = monthDays(month);
  const inProgress = monthOfDay(today) === month;

  const byCategory = new Map<string, CategoryFact>();
  const bucket = (row: FactRow) => {
    const key = row.categoryId ?? "";
    const fact = byCategory.get(key) ?? {
      categoryId: row.categoryId,
      name: row.category,
      total: 0,
      previous: 0,
      change: 0,
    };
    byCategory.set(key, fact);
    return fact;
  };
  for (const row of current) bucket(row).total += row.amount;
  for (const row of previous) bucket(row).previous += row.amount;
  const categories = [...byCategory.values()].map((fact) => ({
    ...fact,
    total: round(fact.total),
    previous: round(fact.previous),
    change: round(fact.total - fact.previous),
  }));

  const typical = new Map<string, number[]>();
  for (const row of history) {
    if (!row.categoryId || row.amount <= 0) continue;
    typical.set(row.categoryId, [...(typical.get(row.categoryId) ?? []), row.amount]);
  }
  const unusual = current
    .flatMap((row) => {
      const past = row.categoryId ? typical.get(row.categoryId) : undefined;
      if (!past || past.length < UNUSUAL_MIN_HISTORY || row.amount < UNUSUAL_MIN_AMOUNT) return [];
      const mean = past.reduce((total, value) => total + value, 0) / past.length;
      const ratio = mean > 0 ? row.amount / mean : 0;
      if (ratio < UNUSUAL_RATIO) return [];
      return [
        {
          date: row.date,
          description: clip(row.description),
          category: row.category,
          amount: round(row.amount),
          typical: round(mean),
          ratio: Math.round(ratio * 10) / 10,
        },
      ];
    })
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, SUMMARY_LIMITS.unusual);

  const total = sum(current);
  const before = sum(previous);
  return {
    month,
    previousMonth,
    inProgress,
    daysCovered: inProgress ? Number(today.slice(8, 10)) : days,
    daysInMonth: days,
    spending: {
      total,
      previous: before,
      change: round(total - before),
      changePct: before > 0 ? Math.round(((total - before) / before) * 1000) / 10 : null,
      count: current.length,
    },
    income: { total: round(input.income.total), previous: round(input.income.previous) },
    categories: [...categories].sort((a, b) => b.total - a.total).slice(0, SUMMARY_LIMITS.categories),
    biggestChanges: [...categories]
      .filter((fact) => Math.abs(fact.change) >= 1)
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
      .slice(0, SUMMARY_LIMITS.changes),
    budgets: input.budgets,
    unusual,
    largest: [...current]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, SUMMARY_LIMITS.largest)
      .map((row) => ({
        date: row.date,
        description: clip(row.description),
        category: row.category,
        amount: round(row.amount),
      })),
    truncated: input.truncated,
  };
}

export function allowedNumbers(facts: unknown) {
  const values = new Set<number>();
  const visit = (value: unknown) => {
    if (typeof value === "number" && Number.isFinite(value)) {
      values.add(Math.abs(value));
      values.add(Math.round(Math.abs(value)));
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") Object.values(value).forEach(visit);
  };
  visit(facts);
  return [...values];
}

const NUMBER = /\d{1,3}(?:[.,\s\u00a0]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/g;

export function parseLocaleNumbers(text: string, locale: string) {
  const decimal = locale === "en-US" ? "." : ",";
  return [...text.replace(/\d{4}-\d{2}(?:-\d{2})?/g, " ").matchAll(NUMBER)].map(([raw]) => {
    const compact = raw.replace(/[\s\u00a0]/g, "");
    const lastSep = Math.max(compact.lastIndexOf("."), compact.lastIndexOf(","));
    const tail = lastSep >= 0 ? compact.slice(lastSep + 1) : "";
    const isDecimal = lastSep >= 0 && compact[lastSep] === decimal && tail.length <= 2;
    const whole = (isDecimal ? compact.slice(0, lastSep) : compact).replace(/[.,]/g, "");
    return Number(isDecimal ? `${whole}.${tail}` : whole);
  });
}

function harmless(value: number) {
  return (Number.isInteger(value) && value <= 31) || (Number.isInteger(value) && value >= 1900 && value <= 2100);
}

export function scrubNarrative(text: string, facts: unknown, locale: string) {
  const allowed = allowedNumbers(facts);
  const known = (value: number) => harmless(value) || allowed.some((fact) => Math.abs(fact - value) <= 0.51);
  const other = locale === "en-US" ? "pt-BR" : "en-US";
  const sentences = text
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+(?=\S)/);
  const kept = sentences.filter((sentence) => {
    const alternative = parseLocaleNumbers(sentence, other);
    return parseLocaleNumbers(sentence, locale).every((value, i) => known(value) || known(alternative[i]));
  });
  return { text: kept.join(" ").slice(0, SUMMARY_LIMITS.text).trim(), dropped: sentences.length - kept.length };
}
