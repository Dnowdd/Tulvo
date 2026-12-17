import { todayUtc } from "@/lib/dates";
import {
  budgetProgress,
  monthBounds,
  monthOf,
  rankByPressure,
  type BudgetProgress,
  type YearMonth,
} from "@/lib/budget-math";
import { prisma } from "@/lib/prisma";

export interface BudgetDTO extends BudgetProgress {
  id: string;
  categoryId: string;
  categoryName: string;
  hue: number;
}

export interface BudgetCategoryOption {
  id: string;
  name: string;
  hue: number;
  budgeted: boolean;
}

export interface BudgetsData {
  month: YearMonth;
  budgets: BudgetDTO[];
  totalLimit: number;
  totalSpent: number;
}

export function currentMonth(): YearMonth {
  return monthOf(todayUtc());
}

async function spendingByCategory(userId: string, categoryIds: string[], month: YearMonth) {
  const { start, end } = monthBounds(month);
  const where = { userId, categoryId: { in: categoryIds }, date: { gte: start, lt: end } };
  const [transactions, cardExpenses] = await Promise.all([
    prisma.transaction.groupBy({ by: ["categoryId"], where: { ...where, kind: "SAIDA" }, _sum: { amount: true } }),
    prisma.cardExpense.groupBy({ by: ["categoryId"], where, _sum: { amount: true } }),
  ]);
  const spent = new Map<string, number>();
  const add = (id: string | null, value: number) => {
    if (id) spent.set(id, (spent.get(id) ?? 0) + value);
  };
  for (const row of transactions) add(row.categoryId, -(row._sum.amount?.toNumber() ?? 0));
  for (const row of cardExpenses) add(row.categoryId, row._sum.amount?.toNumber() ?? 0);
  return spent;
}

export async function getBudgets(userId: string, month: YearMonth = currentMonth()): Promise<BudgetsData> {
  const rows = await prisma.budget.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: { id: true, limit: true, category: { select: { id: true, name: true, hue: true } } },
  });
  const spent = rows.length
    ? await spendingByCategory(
        userId,
        rows.map((row) => row.category.id),
        month,
      )
    : new Map<string, number>();

  const budgets = rows.map((row) => ({
    id: row.id,
    categoryId: row.category.id,
    categoryName: row.category.name,
    hue: row.category.hue,
    ...budgetProgress(spent.get(row.category.id) ?? 0, row.limit.toNumber()),
  }));

  return {
    month,
    budgets,
    totalLimit: budgets.reduce((sum, budget) => sum + budget.limit, 0),
    totalSpent: budgets.reduce((sum, budget) => sum + budget.spent, 0),
  };
}

export async function getBudgetHighlights(userId: string, count = 3) {
  const data = await getBudgets(userId);
  return { ...data, budgets: rankByPressure(data.budgets).slice(0, count), total: data.budgets.length };
}

export async function getBudgetCategoryOptions(userId: string): Promise<BudgetCategoryOption[]> {
  const rows = await prisma.category.findMany({
    where: { userId, kind: "DESPESA" },
    orderBy: { name: "asc" },
    select: { id: true, name: true, hue: true, budget: { select: { id: true } } },
  });
  return rows.map(({ budget, ...category }) => ({ ...category, budgeted: budget != null }));
}
