import "server-only";
import { getBudgets } from "@/lib/budgets";
import { INVOICE_PAYMENT_PREFIX, loadSpendingRows } from "@/lib/ai/finance-tools";
import {
  buildMonthFacts,
  fingerprintOf,
  monthDays,
  shiftMonthKey,
  summaryCacheKey,
  summaryState,
  type MonthFacts,
} from "@/lib/ai/month-summary-math";
import { prisma } from "@/lib/prisma";

export interface MonthNarrative {
  headline: string;
  overview: string;
  suggestions: string[];
}

export interface MonthSummaryDTO {
  month: string;
  facts: MonthFacts;
  narrative: MonthNarrative;
  model: string;
  locale: string;
  generatedAt: string;
  dataChanged: boolean;
  languageChanged: boolean;
}

const at = (day: string) => new Date(`${day}T00:00:00Z`);

async function income(userId: string, month: string) {
  const { from, to } = monthDays(month);
  const result = await prisma.transaction.aggregate({
    where: { userId, kind: "ENTRADA", transferGroupId: null, date: { gte: at(from), lte: at(to) } },
    _sum: { amount: true },
  });
  return result._sum.amount?.toNumber() ?? 0;
}

export async function loadMonthFacts(userId: string, month: string, today: string): Promise<MonthFacts> {
  const from = monthDays(shiftMonthKey(month, -3)).from;
  const { to } = monthDays(month);
  const [y, m] = month.split("-").map(Number);
  const [{ rows, truncated }, now, before, budgets] = await Promise.all([
    loadSpendingRows(userId, { from, to }),
    income(userId, month),
    income(userId, shiftMonthKey(month, -1)),
    getBudgets(userId, { y, m }),
  ]);
  return buildMonthFacts({
    month,
    today,
    rows,
    truncated,
    income: { total: now, previous: before },
    budgets: budgets.budgets.map((budget) => ({
      category: budget.categoryName,
      categoryId: budget.categoryId,
      limit: budget.limit,
      spent: Math.round(budget.spent * 100) / 100,
      pct: Math.round(budget.pct),
      status: budget.status,
    })),
  });
}

export async function monthFingerprint(userId: string, month: string) {
  const from = monthDays(shiftMonthKey(month, -1)).from;
  const { to } = monthDays(month);
  const date = { gte: at(from), lte: at(to) };
  const [transactions, cardExpenses, budgets] = await Promise.all([
    prisma.transaction.aggregate({
      where: { userId, date, NOT: { description: { startsWith: INVOICE_PAYMENT_PREFIX } } },
      _sum: { amount: true },
      _count: true,
      _max: { updatedAt: true },
    }),
    prisma.cardExpense.aggregate({
      where: { userId, date },
      _sum: { amount: true },
      _count: true,
      _max: { updatedAt: true },
    }),
    prisma.budget.aggregate({ where: { userId }, _sum: { limit: true }, _count: true, _max: { updatedAt: true } }),
  ]);
  return fingerprintOf({
    tx: [transactions._count, transactions._sum.amount?.toString() ?? "0", transactions._max.updatedAt],
    ce: [cardExpenses._count, cardExpenses._sum.amount?.toString() ?? "0", cardExpenses._max.updatedAt],
    budgets: [budgets._count, budgets._sum.limit?.toString() ?? "0", budgets._max.updatedAt],
  });
}

export async function readMonthSummary(userId: string, month: string) {
  return prisma.monthlySummary.findUnique({ where: summaryCacheKey(userId, month) });
}

export async function getMonthSummary(userId: string, month: string, locale: string): Promise<MonthSummaryDTO | null> {
  const row = await readMonthSummary(userId, month);
  if (!row || row.userId !== userId) return null;
  const state = summaryState(row, await monthFingerprint(userId, month), locale);
  return {
    month: row.month,
    facts: row.facts as unknown as MonthFacts,
    narrative: row.narrative as unknown as MonthNarrative,
    model: row.model,
    locale: row.locale,
    generatedAt: row.updatedAt.toISOString(),
    dataChanged: state.dataChanged,
    languageChanged: state.languageChanged,
  };
}

export async function saveMonthSummary(
  userId: string,
  data: {
    month: string;
    locale: string;
    model: string;
    facts: MonthFacts;
    narrative: MonthNarrative;
    fingerprint: string;
  },
) {
  const payload = {
    locale: data.locale,
    model: data.model,
    facts: JSON.parse(JSON.stringify(data.facts)),
    narrative: JSON.parse(JSON.stringify(data.narrative)),
    fingerprint: data.fingerprint,
  };
  return prisma.monthlySummary.upsert({
    where: summaryCacheKey(userId, data.month),
    create: { userId, month: data.month, ...payload },
    update: payload,
  });
}
