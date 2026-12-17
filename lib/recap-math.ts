import type {
  RecapCategory,
  RecapData,
  RecapJars,
  RecapMerchant,
  RecapMerchantStat,
  RecapMonth,
  RecapNetWorth,
  RecapPurchase,
  RecapSubscriptions,
} from "@/lib/recap-types";

export const INVOICE_PAYMENT_PREFIX = "Pagamento fatura";
export const MIN_SPENDING_ENTRIES = 20;
export const MIN_ACTIVE_MONTHS = 3;
const RECURRING_MONTHS = 3;

export interface LedgerTransaction {
  date: Date;
  amount: number;
  kind: "ENTRADA" | "SAIDA" | "MOVIMENTACAO";
  transferGroupId: string | null;
  savingsMove: boolean;
  description: string;
  categoryName: string | null;
  merchant: RecapMerchant | null;
}

export interface LedgerCardExpense {
  date: Date;
  amount: number;
  description: string;
  categoryName: string | null;
  merchant: RecapMerchant | null;
}

export interface SpendRow {
  date: Date;
  spent: number;
  description: string;
  categoryName: string | null;
  merchant: RecapMerchant | null;
}

export interface IncomeRow {
  date: Date;
  amount: number;
}

export interface JarInput {
  balance: number;
  movements: { date: Date; amount: number; kind: string }[];
}

export interface GoalInput {
  name: string;
  target: number;
  current: number;
  updatedAt: Date;
  jars: JarInput[];
}

export interface RecapInput {
  year: number;
  today: Date;
  transactions: LedgerTransaction[];
  cardExpenses: LedgerCardExpense[];
  subscriptionCharges: { date: Date; amount: number; subscriptionId: string }[];
  goals: GoalInput[];
  jars: JarInput[];
  netWorth: { date: string; total: number }[];
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export const yearStart = (year: number) => new Date(Date.UTC(year, 0, 1));
export const yearCutoff = (year: number) => new Date(Date.UTC(year + 1, 0, 1));

export function inYear(date: Date, year: number) {
  const time = date.getTime();
  return time >= yearStart(year).getTime() && time < yearCutoff(year).getTime();
}

export function recapYears(earliest: Date | null, today: Date) {
  const current = today.getUTCFullYear();
  const first = Math.min(earliest ? earliest.getUTCFullYear() : current, current);
  const years: number[] = [];
  for (let year = current; year >= first; year--) years.push(year);
  return years;
}

export function defaultRecapYear(today: Date) {
  return today.getUTCMonth() === 0 ? today.getUTCFullYear() - 1 : today.getUTCFullYear();
}

export function parseRecapYear(value: string | undefined, years: number[], today: Date) {
  const year = Number(value);
  if (Number.isInteger(year) && years.includes(year)) return year;
  const fallback = defaultRecapYear(today);
  return years.includes(fallback) ? fallback : (years[0] ?? fallback);
}

export function recapBannerYear(today: Date) {
  const month = today.getUTCMonth();
  if (month === 11) return today.getUTCFullYear();
  if (month === 0) return today.getUTCFullYear() - 1;
  return null;
}

export function isSpending(row: LedgerTransaction) {
  return (
    row.kind === "SAIDA" &&
    row.transferGroupId == null &&
    !row.savingsMove &&
    row.amount < 0 &&
    !row.description.startsWith(INVOICE_PAYMENT_PREFIX)
  );
}

export function isIncome(row: LedgerTransaction) {
  return row.kind === "ENTRADA" && row.transferGroupId == null && !row.savingsMove && row.amount > 0;
}

export function spendingRows(transactions: LedgerTransaction[], cardExpenses: LedgerCardExpense[], year: number) {
  const rows: SpendRow[] = [];
  for (const row of transactions) {
    if (!isSpending(row) || !inYear(row.date, year)) continue;
    rows.push({
      date: row.date,
      spent: -row.amount,
      description: row.description,
      categoryName: row.categoryName,
      merchant: row.merchant,
    });
  }
  for (const row of cardExpenses) {
    if (!inYear(row.date, year)) continue;
    rows.push({
      date: row.date,
      spent: row.amount,
      description: row.description,
      categoryName: row.categoryName,
      merchant: row.merchant,
    });
  }
  return rows;
}

export function incomeRows(transactions: LedgerTransaction[], year: number): IncomeRow[] {
  return transactions
    .filter((row) => isIncome(row) && inYear(row.date, year))
    .map((row) => ({ date: row.date, amount: row.amount }));
}

export function lastMonth(year: number, today: Date) {
  if (today.getUTCFullYear() > year) return 11;
  if (today.getUTCFullYear() < year) return -1;
  return today.getUTCMonth();
}

export function monthTotals(rows: SpendRow[]): RecapMonth[] {
  const totals = Array.from({ length: 12 }, () => 0);
  for (const row of rows) totals[row.date.getUTCMonth()] += row.spent;
  return totals.map((spent, month) => ({ month, spent: round2(spent) }));
}

export function extremeMonths(months: RecapMonth[], last: number) {
  const active = months.filter((row) => row.month <= last && row.spent > 0);
  if (!active.length) return { most: null, least: null };
  let most = active[0];
  for (const row of active) if (row.spent > most.spent) most = row;
  const rest = active.filter((row) => row !== most);
  let least = rest[0] ?? null;
  for (const row of rest) if (least && row.spent < least.spent) least = row;
  return { most: most.month, least: least?.month ?? null };
}

export function topCategories(rows: SpendRow[], limit = 5): RecapCategory[] {
  const totals = new Map<string | null, number>();
  for (const row of rows) totals.set(row.categoryName, (totals.get(row.categoryName) ?? 0) + row.spent);
  const all = [...totals.values()].filter((value) => value > 0).reduce((sum, value) => sum + value, 0);
  return [...totals.entries()]
    .filter(([, spent]) => spent > 0)
    .sort((a, b) => b[1] - a[1] || (a[0] ?? "\uffff").localeCompare(b[0] ?? "\uffff"))
    .slice(0, limit)
    .map(([name, spent]) => ({ name, spent: round2(spent), share: all > 0 ? spent / all : 0 }));
}

export function merchantStats(rows: SpendRow[]) {
  const stats = new Map<string, RecapMerchantStat>();
  for (const row of rows) {
    if (!row.merchant || row.spent <= 0) continue;
    const stat = stats.get(row.merchant.id) ?? { merchant: row.merchant, visits: 0, spent: 0 };
    stat.visits += 1;
    stat.spent += row.spent;
    stats.set(row.merchant.id, stat);
  }
  const list = [...stats.values()].map((stat) => ({ ...stat, spent: round2(stat.spent) }));
  const byName = (a: RecapMerchantStat, b: RecapMerchantStat) => a.merchant.name.localeCompare(b.merchant.name);
  const favorite = [...list].sort((a, b) => b.visits - a.visits || b.spent - a.spent || byName(a, b))[0] ?? null;
  const top = [...list].sort((a, b) => b.spent - a.spent || b.visits - a.visits || byName(a, b))[0] ?? null;
  return { favorite, top };
}

const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\d+/g, "").replace(/\s+/g, " ").trim();

export function biggestPurchase(rows: SpendRow[]): RecapPurchase | null {
  const months = new Map<string, Set<number>>();
  for (const row of rows) {
    const key = normalize(row.description);
    const set = months.get(key) ?? new Set<number>();
    set.add(row.date.getUTCMonth());
    months.set(key, set);
  }
  const positive = rows.filter((row) => row.spent > 0);
  const oneOff = positive.filter((row) => (months.get(normalize(row.description))?.size ?? 0) < RECURRING_MONTHS);
  const pool = oneOff.length ? oneOff : positive;
  let best: SpendRow | null = null;
  for (const row of pool) {
    if (!best || row.spent > best.spent || (row.spent === best.spent && row.date < best.date)) best = row;
  }
  if (!best) return null;
  return {
    description: best.merchant?.name ?? best.description,
    amount: round2(best.spent),
    date: best.date.toISOString().slice(0, 10),
    merchant: best.merchant,
  };
}

export function subscriptionTotals(
  charges: RecapInput["subscriptionCharges"],
  year: number,
): RecapSubscriptions | null {
  const inside = charges.filter((charge) => inYear(charge.date, year));
  if (!inside.length) return null;
  return {
    total: round2(inside.reduce((sum, charge) => sum + charge.amount, 0)),
    charges: inside.length,
    services: new Set(inside.map((charge) => charge.subscriptionId)).size,
  };
}

const jarDelta = (kind: string, amount: number) => (kind === "RESGATAR" ? -amount : amount);

export function jarBalanceAt(jar: JarInput, cutoff: Date) {
  const later = jar.movements
    .filter((movement) => movement.date.getTime() >= cutoff.getTime())
    .reduce((sum, movement) => sum + jarDelta(movement.kind, movement.amount), 0);
  return round2(jar.balance - later);
}

export function jarGrowth(jars: JarInput[], year: number): RecapJars | null {
  if (!jars.length) return null;
  const start = round2(jars.reduce((sum, jar) => sum + jarBalanceAt(jar, yearStart(year)), 0));
  const end = round2(jars.reduce((sum, jar) => sum + jarBalanceAt(jar, yearCutoff(year)), 0));
  const deposited = round2(
    jars
      .flatMap((jar) => jar.movements)
      .filter((movement) => movement.kind === "GUARDAR" && inYear(movement.date, year))
      .reduce((sum, movement) => sum + movement.amount, 0),
  );
  if (start === 0 && end === 0) return null;
  return { start, end, growth: round2(end - start), deposited };
}

export function goalsReached(goals: GoalInput[], year: number) {
  const names: string[] = [];
  for (const goal of goals) {
    if (goal.target <= 0) continue;
    if (goal.jars.length) {
      const before = goal.jars.reduce((sum, jar) => sum + jarBalanceAt(jar, yearStart(year)), 0);
      const after = goal.jars.reduce((sum, jar) => sum + jarBalanceAt(jar, yearCutoff(year)), 0);
      if (before < goal.target && after >= goal.target) names.push(goal.name);
    } else if (goal.current >= goal.target && inYear(goal.updatedAt, year)) {
      names.push(goal.name);
    }
  }
  return names;
}

export function netWorthChange(points: RecapInput["netWorth"], year: number, last: number): RecapNetWorth | null {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const first = `${year}-01-01`;
  const end = `${year + 1}-01-01`;
  const before = sorted.filter((point) => point.date < first).at(-1);
  const inside = sorted.filter((point) => point.date >= first && point.date < end);
  const start = before ?? inside[0];
  const close = inside.at(-1);
  if (!start || !close || start.date === close.date) return null;
  const series: number[] = [start.total];
  for (let month = 0; month <= last; month++) {
    const monthEnd = `${year}-${String(month + 2).padStart(2, "0")}-01`;
    const point = month === 11 ? close : inside.filter((row) => row.date < monthEnd).at(-1);
    series.push(point?.total ?? series[series.length - 1]);
  }
  const change = round2(close.total - start.total);
  return {
    start: start.total,
    end: close.total,
    change,
    changePct: start.total !== 0 ? change / Math.abs(start.total) : null,
    series,
  };
}

export function buildRecap(input: RecapInput): RecapData {
  const { year, today } = input;
  const spending = spendingRows(input.transactions, input.cardExpenses, year);
  const income = incomeRows(input.transactions, year);
  const spent = round2(spending.reduce((sum, row) => sum + row.spent, 0));
  const earned = round2(income.reduce((sum, row) => sum + row.amount, 0));
  const saved = round2(earned - spent);
  const last = lastMonth(year, today);
  const months = monthTotals(spending);
  const extremes = extremeMonths(months, last);
  const activeMonths = months.filter((row) => row.spent > 0).length;
  const entries = spending.filter((row) => row.spent > 0).length;
  const merchants = merchantStats(spending);
  return {
    year,
    inProgress: today.getTime() < yearCutoff(year).getTime(),
    enough: entries >= MIN_SPENDING_ENTRIES && activeMonths >= MIN_ACTIVE_MONTHS,
    entries,
    totals: { spent, income: earned, saved, savingsRate: earned > 0 ? saved / earned : null },
    months,
    mostMonth: extremes.most,
    leastMonth: extremes.least,
    categories: topCategories(spending),
    favoriteMerchant: merchants.favorite,
    topMerchant: merchants.top,
    biggestPurchase: biggestPurchase(spending),
    subscriptions: subscriptionTotals(input.subscriptionCharges, year),
    goalsReached: goalsReached(input.goals, year),
    jars: jarGrowth(input.jars, year),
    netWorth: netWorthChange(input.netWorth, year, last),
  };
}
