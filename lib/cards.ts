import type { Locale } from "@/i18n/config";
import { dayLabel, isoDay, weekdayLabel } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import type { StatementEntryDTO, StatementFilters } from "@/lib/transactions";
import { merchantSelect, toMerchantDTO } from "@/lib/merchants/data";
import type { MerchantDTO } from "@/lib/merchants/types";
import type { TagRef } from "@/lib/tag-math";
import { sortTags, tagSelect } from "@/lib/tags";

export interface CardExpenseDTO {
  id: string;
  description: string;
  notes: string | null;
  merchant: MerchantDTO | null;
  categoryName: string | null;
  dayLabel: string;
  amount: number;
  tags: TagRef[];
}

export interface CreditCardDTO {
  id: string;
  name: string;
  brand: string;
  last4: string | null;
  creditLimit: number;
  closingDay: number;
  dueDay: number;
  hue: number;
  openAmount: number;
  recentExpenses: CardExpenseDTO[];
}

export async function getCardStatementEntries(
  userId: string,
  filters: StatementFilters,
  locale: Locale = "pt-BR",
): Promise<StatementEntryDTO[]> {
  if (filters.type === "entradas" || filters.accountId) return [];

  const monthFilter = filters.month
    ? (() => {
        const [y, m] = filters.month.split("-").map(Number);
        return { date: { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) } };
      })()
    : {};

  const rows = await prisma.cardExpense.findMany({
    where: {
      userId,
      card: { is: { archivedAt: null } },
      ...monthFilter,
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.tagId ? { tags: { some: { id: filters.tagId } } } : {}),
      ...(filters.q
        ? {
            OR: [
              { description: { contains: filters.q, mode: "insensitive" } },
              { notes: { contains: filters.q, mode: "insensitive" } },
              { category: { is: { name: { contains: filters.q, mode: "insensitive" } } } },
              { card: { is: { name: { contains: filters.q, mode: "insensitive" } } } },
              { tags: { some: { name: { contains: filters.q, mode: "insensitive" } } } },
            ],
          }
        : {}),
    },
    include: {
      category: { select: { name: true, hue: true } },
      card: { select: { name: true } },
      merchant: { select: merchantSelect },
      tags: { select: tagSelect },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 100,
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
    accountName: row.card.name,
    accountBank: "",
    accountId: "",
    amount: -row.amount.toNumber(),
    kind: "SAIDA",
    isTransfer: false,
    source: "card",
    merchant: toMerchantDTO(row.merchant),
    tags: sortTags(row.tags),
  }));
}

export interface PaidInvoiceDTO {
  id: string;
  paidLabel: string;
  total: number;
  count: number;
  expenses: CardExpenseDTO[];
}

export async function getCardInvoices(
  userId: string,
  cardId: string,
  locale: Locale = "pt-BR",
): Promise<PaidInvoiceDTO[]> {
  const card = await prisma.creditCard.findFirst({ where: { id: cardId, userId }, select: { id: true } });
  if (!card) return [];

  const rows = await prisma.cardExpense.findMany({
    where: { userId, cardId, paidAt: { not: null } },
    orderBy: [{ paidAt: "desc" }, { date: "desc" }],
    include: {
      category: { select: { name: true } },
      merchant: { select: merchantSelect },
      tags: { select: tagSelect },
    },
  });

  const invoices = new Map<string, PaidInvoiceDTO>();
  for (const row of rows) {
    const key = row.paidAt!.toISOString();
    let invoice = invoices.get(key);
    if (!invoice) {
      invoice = { id: key, paidLabel: dayLabel(row.paidAt!, locale), total: 0, count: 0, expenses: [] };
      invoices.set(key, invoice);
    }
    const amount = row.amount.toNumber();
    invoice.total += amount;
    invoice.count += 1;
    invoice.expenses.push({
      id: row.id,
      description: row.description,
      notes: row.notes,
      merchant: toMerchantDTO(row.merchant),
      categoryName: row.category?.name ?? null,
      dayLabel: dayLabel(row.date, locale),
      amount,
      tags: sortTags(row.tags),
    });
  }

  return [...invoices.values()];
}

export async function getCreditCards(userId: string, locale: Locale = "pt-BR"): Promise<CreditCardDTO[]> {
  const [cards, openSums] = await Promise.all([
    prisma.creditCard.findMany({
      where: { userId, archivedAt: null },
      orderBy: { createdAt: "asc" },
      include: {
        expenses: {
          where: { paidAt: null },
          orderBy: [{ date: "desc" }, { createdAt: "desc" }],
          take: 4,
          include: {
            category: { select: { name: true } },
            merchant: { select: merchantSelect },
            tags: { select: tagSelect },
          },
        },
      },
    }),
    prisma.cardExpense.groupBy({
      by: ["cardId"],
      where: { userId, paidAt: null, card: { is: { archivedAt: null } } },
      _sum: { amount: true },
    }),
  ]);

  const openByCard = new Map(openSums.map((row) => [row.cardId, row._sum.amount?.toNumber() ?? 0]));

  return cards.map((card) => ({
    id: card.id,
    name: card.name,
    brand: card.brand,
    last4: card.last4,
    creditLimit: card.creditLimit.toNumber(),
    closingDay: card.closingDay,
    dueDay: card.dueDay,
    hue: card.hue,
    openAmount: openByCard.get(card.id) ?? 0,
    recentExpenses: card.expenses.map((expense) => ({
      id: expense.id,
      description: expense.description,
      notes: expense.notes,
      merchant: toMerchantDTO(expense.merchant),
      categoryName: expense.category?.name ?? null,
      dayLabel: dayLabel(expense.date, locale),
      amount: expense.amount.toNumber(),
      tags: sortTags(expense.tags),
    })),
  }));
}
