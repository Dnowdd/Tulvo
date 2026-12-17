import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { monthName } from "@/lib/dates";
import type { CategoryTrend, MonthFlow, ReportData, ReportPeriodKey } from "@/lib/report-types";
import { prisma } from "@/lib/prisma";
import { aggregateTagSpend, type TagSpend } from "@/lib/tag-math";
import { tagSelect } from "@/lib/tags";

interface YearMonth {
  y: number;
  m: number;
}

function monthsFor(period: ReportPeriodKey, ref: Date): YearMonth[] {
  const y = ref.getUTCFullYear();
  const m = ref.getUTCMonth();
  const list: YearMonth[] = [];
  if (period === "6m") {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(y, m - i, 1));
      list.push({ y: d.getUTCFullYear(), m: d.getUTCMonth() });
    }
  } else if (period === "ano") {
    for (let mm = 0; mm <= m; mm++) list.push({ y, m: mm });
  } else {
    for (let mm = 0; mm < 12; mm++) list.push({ y: y - 1, m: mm });
  }
  return list;
}

function monthLabel({ y, m }: YearMonth, locale: Locale, withYear = false) {
  const name = monthName(m, locale, "short");
  if (!withYear) return name;
  return locale === "en-US" ? `${name} ${y}` : `${name} de ${y}`;
}

function rangeOf({ y, m }: YearMonth) {
  return { start: new Date(Date.UTC(y, m, 1)), end: new Date(Date.UTC(y, m + 1, 1)) };
}

async function categorySpend(userId: string, ym: YearMonth) {
  const { start, end } = rangeOf(ym);
  const grouped = await prisma.transaction.groupBy({
    by: ["categoryId"],
    where: { userId, kind: "SAIDA", date: { gte: start, lt: end } },
    _sum: { amount: true },
  });
  const map = new Map<string, number>();
  for (const row of grouped) {
    map.set(row.categoryId ?? "—", Math.abs(row._sum.amount?.toNumber() ?? 0));
  }
  return map;
}

async function tagSpend(userId: string, start: Date, end: Date): Promise<TagSpend[]> {
  const where = { userId, date: { gte: start, lt: end }, tags: { some: {} } };
  const select = { amount: true, tags: { select: { id: true } } };
  const [transactions, cardExpenses, tags] = await Promise.all([
    prisma.transaction.findMany({ where: { ...where, kind: "SAIDA" }, select }),
    prisma.cardExpense.findMany({ where, select }),
    prisma.tag.findMany({ where: { userId }, select: tagSelect }),
  ]);
  if (!tags.length) return [];
  const rows = [
    ...transactions.map((row) => ({ tagIds: row.tags.map((tag) => tag.id), spent: -row.amount.toNumber() })),
    ...cardExpenses.map((row) => ({ tagIds: row.tags.map((tag) => tag.id), spent: row.amount.toNumber() })),
  ];
  return aggregateTagSpend(rows, tags);
}

export async function getReport(userId: string, period: ReportPeriodKey, locale: Locale): Promise<ReportData> {
  const t = await getTranslations({ locale, namespace: "reports.data" });
  const months = monthsFor(period, new Date());
  const first = months[0];
  const last = months[months.length - 1];
  const windowStart = rangeOf(first).start;
  const windowEnd = rangeOf(last).end;

  const txs = await prisma.transaction.findMany({
    where: { userId, kind: { in: ["ENTRADA", "SAIDA"] }, date: { gte: windowStart, lt: windowEnd } },
    select: { date: true, kind: true, amount: true },
  });

  const buckets = new Map<string, { income: number; expense: number }>();
  for (const ym of months) buckets.set(`${ym.y}-${ym.m}`, { income: 0, expense: 0 });
  for (const tx of txs) {
    const key = `${tx.date.getUTCFullYear()}-${tx.date.getUTCMonth()}`;
    const bucket = buckets.get(key);
    if (!bucket) continue;
    const value = tx.amount.toNumber();
    if (tx.kind === "ENTRADA") bucket.income += value;
    else bucket.expense += Math.abs(value);
  }

  const flow: MonthFlow[] = months.map((ym) => {
    const bucket = buckets.get(`${ym.y}-${ym.m}`)!;
    return { m: monthLabel(ym, locale), income: bucket.income, expense: bucket.expense };
  });

  const totalIncome = flow.reduce((s, x) => s + x.income, 0);
  const totalExpense = flow.reduce((s, x) => s + x.expense, 0);
  const avgIncome = totalIncome / months.length;
  const avgExpense = totalExpense / months.length;
  const saveRate = avgIncome > 0 ? ((avgIncome - avgExpense) / avgIncome) * 100 : 0;

  const prevMonth: YearMonth = (() => {
    const d = new Date(Date.UTC(last.y, last.m - 1, 1));
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
  })();

  const [refSpend, prevSpend, tags] = await Promise.all([
    categorySpend(userId, last),
    categorySpend(userId, prevMonth),
    tagSpend(userId, windowStart, windowEnd),
  ]);
  const categoryIds = [...new Set([...refSpend.keys(), ...prevSpend.keys()])].filter((id) => id !== "—");
  const names = await prisma.category.findMany({
    where: { id: { in: categoryIds } },
    select: { id: true, name: true },
  });
  const nameById = new Map(names.map((c) => [c.id, c.name]));

  const categories: CategoryTrend[] = [...refSpend.entries()]
    .map(([id, value]) => ({
      name: id === "—" ? t("uncategorized") : (nameById.get(id) ?? t("uncategorized")),
      value,
      prev: prevSpend.get(id) ?? 0,
    }))
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  const periodLabel =
    first.y === last.y
      ? t("periodSameYear", { start: monthLabel(first, locale), end: monthLabel(last, locale), year: last.y })
      : `${monthLabel(first, locale, true)} – ${monthLabel(last, locale, true)}`;

  return {
    periodLabel,
    flow,
    avgIncome,
    avgExpense,
    saveRate,
    categories,
    tags,
    refMonthLabel: monthLabel(last, locale, true),
  };
}
