import type { Locale } from "@/i18n/config";
import { dayLabel, isoDay, weekdayLabel } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { CategoryKind, TransactionKind } from "@/lib/generated/prisma/enums";
import { merchantSelect, toMerchantDTO } from "@/lib/merchants/data";
import type { MerchantDTO } from "@/lib/merchants/types";
import { prisma } from "@/lib/prisma";
import type { TagRef } from "@/lib/tag-math";
import { sortTags, tagSelect } from "@/lib/tags";

export interface StatementFilters {
  q?: string;
  categoryId?: string;
  tagId?: string;
  accountId?: string;
  type?: "entradas" | "saidas";
  month?: string; // YYYY-MM
}

export interface StatementEntryDTO {
  id: string;
  date: string;
  dayLabel: string;
  weekday: string;
  description: string;
  notes: string | null;
  categoryName: string | null;
  categoryHue: number | null;
  categoryId: string | null;
  accountName: string;
  accountBank: string;
  accountId: string;
  amount: number;
  kind: TransactionKind;
  isTransfer: boolean;
  source: "tx" | "card";
  merchant: MerchantDTO | null;
  tags: TagRef[];
}

export interface StatementStats {
  income: number;
  expense: number;
  net: number;
  count: number;
}

export interface CategoryOption {
  id: string;
  name: string;
  hue: number;
  kind: CategoryKind;
}

export interface AccountOption {
  id: string;
  name: string;
  bank: string;
}

function buildWhere(userId: string, filters: StatementFilters): Prisma.TransactionWhereInput {
  const where: Prisma.TransactionWhereInput = { userId };
  if (filters.q) {
    where.OR = [
      { description: { contains: filters.q, mode: "insensitive" } },
      { notes: { contains: filters.q, mode: "insensitive" } },
      { category: { is: { name: { contains: filters.q, mode: "insensitive" } } } },
      { account: { is: { name: { contains: filters.q, mode: "insensitive" } } } },
      { merchant: { is: { name: { contains: filters.q, mode: "insensitive" } } } },
      { tags: { some: { name: { contains: filters.q, mode: "insensitive" } } } },
    ];
  }
  if (filters.categoryId) where.categoryId = filters.categoryId;
  if (filters.tagId) where.tags = { some: { id: filters.tagId } };
  if (filters.accountId) where.accountId = filters.accountId;
  if (filters.type === "entradas") where.amount = { gt: 0 };
  if (filters.type === "saidas") where.amount = { lt: 0 };
  if (filters.month) {
    const [y, m] = filters.month.split("-").map(Number);
    where.date = { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) };
  }
  return where;
}

export const STATEMENT_PAGE = 50;

export async function fetchStatementEntries(
  userId: string,
  filters: StatementFilters,
  skip: number,
  locale: Locale,
  take = STATEMENT_PAGE,
): Promise<StatementEntryDTO[]> {
  const rows = await prisma.transaction.findMany({
    where: buildWhere(userId, filters),
    include: {
      category: { select: { name: true, hue: true } },
      account: { select: { name: true, bank: true } },
      merchant: { select: merchantSelect },
      tags: { select: tagSelect },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    skip,
    take,
  });

  return rows.map((row) => ({
    id: row.id,
    date: isoDay(row.date),
    dayLabel: dayLabel(row.date, locale),
    weekday: weekdayLabel(row.date, locale),
    description: row.description,
    notes: row.notes,
    categoryName: row.category?.name ?? null,
    categoryHue: row.category?.hue ?? null,
    categoryId: row.categoryId,
    accountName: row.account.name,
    accountBank: row.account.bank,
    accountId: row.accountId,
    amount: row.amount.toNumber(),
    kind: row.kind,
    isTransfer: row.transferGroupId != null,
    source: "tx",
    merchant: toMerchantDTO(row.merchant),
    tags: sortTags(row.tags),
  }));
}

export async function getStatement(userId: string, filters: StatementFilters, locale: Locale) {
  const where = buildWhere(userId, filters);
  const [entries, incomeAgg, expenseAgg, netAgg, count] = await Promise.all([
    fetchStatementEntries(userId, filters, 0, locale, STATEMENT_PAGE),
    prisma.transaction.aggregate({ where: { AND: [where, { amount: { gt: 0 } }] }, _sum: { amount: true } }),
    prisma.transaction.aggregate({
      where: { AND: [where, { amount: { lt: 0 }, kind: { not: "MOVIMENTACAO" } }] },
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({ where, _sum: { amount: true } }),
    prisma.transaction.count({ where }),
  ]);

  const stats: StatementStats = {
    income: incomeAgg._sum.amount?.toNumber() ?? 0,
    expense: expenseAgg._sum.amount?.toNumber() ?? 0,
    net: netAgg._sum.amount?.toNumber() ?? 0,
    count,
  };

  return { entries, stats, total: count };
}

export async function getBalanceDelta30d(userId: string) {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 30);
  const agg = await prisma.transaction.aggregate({
    where: { userId, date: { gte: since } },
    _sum: { amount: true },
  });
  return agg._sum.amount?.toNumber() ?? 0;
}
