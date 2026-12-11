import type { BankAccountDTO } from "@/lib/account-types";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getCreditCards, type CreditCardDTO } from "@/lib/cards";
import { getPortfolio, type PortfolioData } from "@/lib/investments";
import { getGoals, type GoalsData } from "@/lib/goals";
import { getCofrinhos } from "@/lib/cofrinhos";
import type { CofrinhosData } from "@/lib/cofrinho-types";
import { getDebtsSummary, type DebtsSummary } from "@/lib/debts";
import type { Locale } from "@/i18n/config";
import { dayLabel, monthRange } from "@/lib/dates";
import {
  computeNetWorth,
  reconstructNetWorthHistory,
  type NetWorthBreakdown,
  type NetWorthPoint,
} from "@/lib/net-worth";
import { prisma } from "@/lib/prisma";
import type { TransactionKind } from "@/lib/generated/prisma/enums";
import { merchantSelect, toMerchantDTO } from "@/lib/merchants/data";
import type { MerchantDTO } from "@/lib/merchants/types";

export interface MonthSummary {
  income: number;
  expense: number;
  free: number;
  incomeDeltaPct: number | null;
  expenseDeltaPct: number | null;
}

export interface CategorySlice {
  name: string | null;
  value: number;
  pct: number;
}

export interface RecentEntry {
  id: string;
  description: string;
  merchant: MerchantDTO | null;
  categoryName: string | null;
  accountName: string;
  dayLabel: string;
  amount: number;
  kind: TransactionKind;
}

export interface DashboardData {
  netWorth: NetWorthBreakdown;
  history: NetWorthPoint[];
  month: MonthSummary;
  monthLabel: string;
  categories: CategorySlice[];
  accounts: BankAccountDTO[];
  cards: CreditCardDTO[];
  recent: RecentEntry[];
  portfolio: PortfolioData;
  goals: GoalsData;
  cofrinhos: CofrinhosData;
  debts: DebtsSummary;
}

async function getMonthSummary(userId: string, range: ReturnType<typeof monthRange>): Promise<MonthSummary> {
  const [income, expense, prevIncome, prevExpense] = await Promise.all([
    prisma.transaction.aggregate({
      where: { userId, kind: "ENTRADA", date: { gte: range.start, lt: range.end } },
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({
      where: { userId, kind: "SAIDA", date: { gte: range.start, lt: range.end } },
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({
      where: { userId, kind: "ENTRADA", date: { gte: range.prevStart, lt: range.prevEnd } },
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({
      where: { userId, kind: "SAIDA", date: { gte: range.prevStart, lt: range.prevEnd } },
      _sum: { amount: true },
    }),
  ]);

  const incomeVal = income._sum.amount?.toNumber() ?? 0;
  const expenseVal = Math.abs(expense._sum.amount?.toNumber() ?? 0);
  const prevIncomeVal = prevIncome._sum.amount?.toNumber() ?? 0;
  const prevExpenseVal = Math.abs(prevExpense._sum.amount?.toNumber() ?? 0);

  return {
    income: incomeVal,
    expense: expenseVal,
    free: incomeVal - expenseVal,
    incomeDeltaPct: prevIncomeVal > 0 ? ((incomeVal - prevIncomeVal) / prevIncomeVal) * 100 : null,
    expenseDeltaPct: prevExpenseVal > 0 ? ((expenseVal - prevExpenseVal) / prevExpenseVal) * 100 : null,
  };
}

async function getCategoryBreakdown(userId: string, range: ReturnType<typeof monthRange>): Promise<CategorySlice[]> {
  const grouped = await prisma.transaction.groupBy({
    by: ["categoryId"],
    where: { userId, kind: "SAIDA", date: { gte: range.start, lt: range.end } },
    _sum: { amount: true },
  });

  const slices = grouped.map((row) => ({
    categoryId: row.categoryId,
    value: Math.abs(row._sum.amount?.toNumber() ?? 0),
  }));
  const total = slices.reduce((s, c) => s + c.value, 0);
  if (total === 0) return [];

  const categoryIds = slices.map((s) => s.categoryId).filter((id): id is string => id != null);
  const categories = await prisma.category.findMany({
    where: { id: { in: categoryIds } },
    select: { id: true, name: true },
  });
  const nameById = new Map(categories.map((c) => [c.id, c.name]));

  return slices
    .map((slice) => ({
      name: slice.categoryId ? (nameById.get(slice.categoryId) ?? null) : null,
      value: slice.value,
      pct: (slice.value / total) * 100,
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
}

async function getRecent(userId: string, locale: Locale): Promise<RecentEntry[]> {
  const rows = await prisma.transaction.findMany({
    where: { userId },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 6,
    include: {
      category: { select: { name: true } },
      account: { select: { name: true } },
      merchant: { select: merchantSelect },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    description: row.description,
    merchant: toMerchantDTO(row.merchant),
    categoryName: row.category?.name ?? null,
    accountName: row.account.name,
    dayLabel: dayLabel(row.date, locale),
    amount: row.amount.toNumber(),
    kind: row.kind,
  }));
}

export async function getDashboard(userId: string, locale: Locale): Promise<DashboardData> {
  const range = monthRange(new Date(), locale);
  const netWorth = await computeNetWorth(userId);

  const [history, month, categories, accounts, cards, recent, portfolio, goals, cofrinhos, debts] = await Promise.all([
    reconstructNetWorthHistory(userId, netWorth),
    getMonthSummary(userId, range),
    getCategoryBreakdown(userId, range),
    getBankAccounts(userId),
    getCreditCards(userId, locale),
    getRecent(userId, locale),
    getPortfolio(userId),
    getGoals(userId),
    getCofrinhos(userId),
    getDebtsSummary(userId),
  ]);

  return {
    netWorth,
    history,
    month,
    monthLabel: range.label,
    categories,
    accounts,
    cards,
    recent,
    portfolio,
    goals,
    cofrinhos,
    debts,
  };
}
