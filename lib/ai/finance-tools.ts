import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import * as z from "zod/v4";
import { parseMonthKey, type YearMonth } from "@/lib/budget-math";
import { getBudgets } from "@/lib/budgets";
import { getCashProjection } from "@/lib/cash-projection-data";
import { isoDay } from "@/lib/dates";
import { computeNetWorth } from "@/lib/net-worth";
import { prisma } from "@/lib/prisma";
import { addDays, pendingOccurrences } from "@/lib/recurrence-math";
import { toRule } from "@/lib/recurring-post";
import { projectCharges, type IntervalUnit } from "@/lib/subscription-schedule";
import { statementHref, type DataSource } from "@/lib/ai/sources";

export const TOOL_LIMITS = {
  defaultRows: 40,
  maxRows: 100,
  groups: 25,
  scanRows: 5000,
  rangeDays: 1100,
  text: 80,
  listNames: 60,
  subscriptions: 40,
  charges: 12,
  bills: 60,
  billDays: 90,
  commitments: 40,
  cashflowMonths: 24,
} as const;

export const INVOICE_PAYMENT_PREFIX = "Pagamento fatura";

const DAY_MS = 86_400_000;

const day = () =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(
      (value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && isoDay(new Date(`${value}T00:00:00Z`)) === value,
      {
        message: "Not a real calendar date",
      },
    )
    .describe("Date as YYYY-MM-DD");

const name = () => z.string().trim().min(1).max(TOOL_LIMITS.text);

function validPeriod({ from, to }: { from: string; to: string }) {
  const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS;
  return span >= 0 && span <= TOOL_LIMITS.rangeDays;
}

const periodRule = {
  message: `"from" must be on or before "to" and the range at most ${TOOL_LIMITS.rangeDays} days`,
  path: ["to"],
};

const limit = () => z.number().int().min(1).max(TOOL_LIMITS.maxRows).optional();

const filterFields = () => ({
  from: day(),
  to: day(),
  text: name()
    .optional()
    .describe(
      "Case-insensitive text in the description or notes; on bank entries it also matches category, account, merchant and tag names, like the statement search",
    ),
  merchant: name()
    .optional()
    .describe("Merchant or store name, matched against the linked merchant and the description"),
  category: name().optional().describe("Category name, case-insensitive"),
  tag: name().optional().describe("Tag name, case-insensitive, without #"),
});

export const toolInputs = {
  get_overview: z.object({}),
  search_transactions: z
    .object({
      ...filterFields(),
      account: name().optional().describe("Bank account name"),
      kind: z.enum(["ENTRADA", "SAIDA", "MOVIMENTACAO"]).optional(),
      limit: limit(),
    })
    .refine(validPeriod, periodRule),
  search_card_expenses: z
    .object({ ...filterFields(), card: name().optional().describe("Credit card name"), limit: limit() })
    .refine(validPeriod, periodRule),
  aggregate_spending: z
    .object({
      ...filterFields(),
      groupBy: z.enum(["category", "merchant", "month", "tag", "account"]),
      source: z.enum(["all", "accounts", "cards"]).optional().describe("Defaults to all"),
    })
    .refine(validPeriod, periodRule),
  monthly_cashflow: z.object({ months: z.number().int().min(1).max(TOOL_LIMITS.cashflowMonths) }),
  list_budgets: z.object({
    month: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .optional()
      .describe("YYYY-MM; defaults to the current month"),
  }),
  list_upcoming_bills: z.object({
    days: z.number().int().min(1).max(TOOL_LIMITS.billDays).optional().describe("Horizon in days, default 30"),
  }),
  list_subscriptions: z.object({
    status: z.enum(["ACTIVE", "CANCELED", "ALL"]).optional().describe("Defaults to ACTIVE"),
    since: day().optional().describe("Start of the price history; defaults to 12 months ago"),
  }),
  cash_projection: z.object({}),
} as const;

export type FinanceToolName = keyof typeof toolInputs;

export interface ToolContext {
  userId: string;
  today: string;
  sources: DataSource[];
}

const money = (value: { toNumber(): number } | number | null | undefined) =>
  Math.round((typeof value === "number" ? value : (value?.toNumber() ?? 0)) * 100) / 100;
const round = (value: number) => Math.round(value * 100) / 100;
const iso = (date: Date) => isoDay(date);
const range = (from: string, to: string) => ({ gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) });
const insensitive = (value: string) => ({ contains: value, mode: "insensitive" as const });
const clip = (value: string, size = 120) => (value.length > size ? `${value.slice(0, size)}…` : value);

type Lookup = { ok: true; id?: string } | { ok: false; error: string; known: string[] };

async function findCategory(userId: string, value?: string): Promise<Lookup> {
  if (!value) return { ok: true };
  const rows = await prisma.category.findMany({
    where: { userId },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
    take: 200,
  });
  const hit = rows.find((row) => row.name.toLowerCase() === value.toLowerCase());
  return hit
    ? { ok: true, id: hit.id }
    : {
        ok: false,
        error: `Unknown category "${value}"`,
        known: rows.slice(0, TOOL_LIMITS.listNames).map((r) => r.name),
      };
}

async function findTag(userId: string, value?: string): Promise<Lookup> {
  if (!value) return { ok: true };
  const wanted = value.replace(/^#+/, "").trim().toLowerCase();
  const rows = await prisma.tag.findMany({
    where: { userId },
    select: { id: true, name: true, normalizedName: true },
    orderBy: { name: "asc" },
    take: 200,
  });
  const hit = rows.find((row) => row.normalizedName === wanted || row.name.toLowerCase() === wanted);
  return hit
    ? { ok: true, id: hit.id }
    : { ok: false, error: `Unknown tag "${value}"`, known: rows.slice(0, TOOL_LIMITS.listNames).map((r) => r.name) };
}

async function findAccount(userId: string, value?: string): Promise<Lookup> {
  if (!value) return { ok: true };
  const rows = await prisma.bankAccount.findMany({ where: { userId }, select: { id: true, name: true }, take: 100 });
  const hit =
    rows.find((row) => row.name.toLowerCase() === value.toLowerCase()) ??
    rows.find((row) => row.name.toLowerCase().includes(value.toLowerCase()));
  return hit
    ? { ok: true, id: hit.id }
    : { ok: false, error: `Unknown account "${value}"`, known: rows.map((r) => r.name) };
}

async function findCard(userId: string, value?: string): Promise<Lookup> {
  if (!value) return { ok: true };
  const rows = await prisma.creditCard.findMany({ where: { userId }, select: { id: true, name: true }, take: 100 });
  const hit =
    rows.find((row) => row.name.toLowerCase() === value.toLowerCase()) ??
    rows.find((row) => row.name.toLowerCase().includes(value.toLowerCase()));
  return hit
    ? { ok: true, id: hit.id }
    : { ok: false, error: `Unknown card "${value}"`, known: rows.map((r) => r.name) };
}

function lookupError(...lookups: Lookup[]) {
  const failed = lookups.find((lookup): lookup is Extract<Lookup, { ok: false }> => !lookup.ok);
  return failed ? { error: failed.error, known: failed.known } : null;
}

interface SharedFilters {
  from: string;
  to: string;
  text?: string;
  merchant?: string;
  categoryId?: string;
  tagId?: string;
}

export function transactionWhere(
  userId: string,
  filters: SharedFilters & { accountId?: string; kind?: "ENTRADA" | "SAIDA" | "MOVIMENTACAO" },
): Prisma.TransactionWhereInput {
  const and: Prisma.TransactionWhereInput[] = [];
  for (const value of [filters.text, filters.merchant]) {
    if (!value) continue;
    const text = insensitive(value);
    and.push({
      OR: [
        { description: text },
        { notes: text },
        { category: { is: { name: text } } },
        { account: { is: { name: text } } },
        { merchant: { is: { name: text } } },
        { tags: { some: { name: text } } },
      ],
    });
  }
  return {
    userId,
    date: range(filters.from, filters.to),
    ...(filters.kind ? { kind: filters.kind } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.accountId ? { accountId: filters.accountId } : {}),
    ...(filters.tagId ? { tags: { some: { id: filters.tagId, userId } } } : {}),
    ...(and.length ? { AND: and } : {}),
  };
}

export function cardExpenseWhere(
  userId: string,
  filters: SharedFilters & { cardId?: string },
): Prisma.CardExpenseWhereInput {
  const and: Prisma.CardExpenseWhereInput[] = [];
  if (filters.text)
    and.push({ OR: [{ description: insensitive(filters.text) }, { notes: insensitive(filters.text) }] });
  if (filters.merchant) {
    and.push({
      OR: [
        { merchant: { is: { name: insensitive(filters.merchant) } } },
        { description: insensitive(filters.merchant) },
        { notes: insensitive(filters.merchant) },
      ],
    });
  }
  return {
    userId,
    date: range(filters.from, filters.to),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.cardId ? { cardId: filters.cardId } : {}),
    ...(filters.tagId ? { tags: { some: { id: filters.tagId, userId } } } : {}),
    ...(and.length ? { AND: and } : {}),
  };
}

export interface SpendingRow {
  date: string;
  amount: number;
  source: "account" | "card";
  description: string;
  categoryId: string | null;
  category: string | null;
  merchant: string | null;
  tags: string[];
  holder: string;
}

export async function loadSpendingRows(
  userId: string,
  filters: SharedFilters,
  source: "all" | "accounts" | "cards" = "all",
) {
  const cap = TOOL_LIMITS.scanRows;
  const accountWhere: Prisma.TransactionWhereInput = {
    ...transactionWhere(userId, { ...filters, kind: "SAIDA" }),
    transferGroupId: null,
    NOT: { description: { startsWith: INVOICE_PAYMENT_PREFIX } },
  };
  const [accountRows, cardRows] = await Promise.all([
    source === "cards"
      ? []
      : prisma.transaction.findMany({
          where: accountWhere,
          orderBy: { date: "desc" },
          take: cap + 1,
          select: {
            date: true,
            amount: true,
            description: true,
            category: { select: { id: true, name: true } },
            merchant: { select: { name: true } },
            tags: { select: { name: true } },
            account: { select: { name: true } },
          },
        }),
    source === "accounts"
      ? []
      : prisma.cardExpense.findMany({
          where: cardExpenseWhere(userId, filters),
          orderBy: { date: "desc" },
          take: cap + 1,
          select: {
            date: true,
            amount: true,
            description: true,
            category: { select: { id: true, name: true } },
            merchant: { select: { name: true } },
            tags: { select: { name: true } },
            card: { select: { name: true } },
          },
        }),
  ]);
  const rows: SpendingRow[] = [
    ...accountRows.slice(0, cap).map((row) => ({
      date: iso(row.date),
      amount: -money(row.amount),
      source: "account" as const,
      description: row.description,
      categoryId: row.category?.id ?? null,
      category: row.category?.name ?? null,
      merchant: row.merchant?.name ?? null,
      tags: row.tags.map((tag) => tag.name),
      holder: row.account.name,
    })),
    ...cardRows.slice(0, cap).map((row) => ({
      date: iso(row.date),
      amount: money(row.amount),
      source: "card" as const,
      description: row.description,
      categoryId: row.category?.id ?? null,
      category: row.category?.name ?? null,
      merchant: row.merchant?.name ?? null,
      tags: row.tags.map((tag) => tag.name),
      holder: row.card.name,
    })),
  ];
  return { rows, truncated: accountRows.length > cap || cardRows.length > cap };
}

export type GroupBy = "category" | "merchant" | "month" | "tag" | "account";

export function groupSpending(rows: readonly SpendingRow[], by: GroupBy, top: number = TOOL_LIMITS.groups) {
  const groups = new Map<string | null, { total: number; count: number }>();
  const add = (key: string | null, amount: number) => {
    const group = groups.get(key) ?? { total: 0, count: 0 };
    group.total += amount;
    group.count += 1;
    groups.set(key, group);
  };
  for (const row of rows) {
    if (by === "tag") {
      if (row.tags.length === 0) add(null, row.amount);
      for (const tag of row.tags) add(tag, row.amount);
    } else if (by === "category") add(row.category, row.amount);
    else if (by === "merchant") add(row.merchant ?? clip(row.description.trim(), 40), row.amount);
    else if (by === "month") add(row.date.slice(0, 7), row.amount);
    else add(row.holder, row.amount);
  }
  const sorted = [...groups]
    .map(([key, group]) => ({ key, total: round(group.total), count: group.count }))
    .sort((a, b) => (by === "month" ? String(a.key).localeCompare(String(b.key)) : b.total - a.total));
  if (sorted.length <= top) return { groups: sorted, others: null };
  const rest = sorted.slice(top);
  return {
    groups: sorted.slice(0, top),
    others: {
      groups: rest.length,
      total: round(rest.reduce((sum, group) => sum + group.total, 0)),
      count: rest.reduce((sum, group) => sum + group.count, 0),
    },
  };
}

function cap<T>(rows: readonly T[], max: number) {
  return { rows: rows.slice(0, max), truncated: rows.length > max };
}

async function overview(ctx: ToolContext) {
  const { userId } = ctx;
  const [netWorth, accounts, cards, goals, cofrinhos, subscriptions, debts, categories, tags] = await Promise.all([
    computeNetWorth(userId),
    prisma.bankAccount.findMany({
      where: { userId, archivedAt: null },
      select: { name: true, bank: true, type: true, balance: true },
      take: 50,
    }),
    prisma.creditCard.findMany({
      where: { userId, archivedAt: null },
      select: {
        name: true,
        creditLimit: true,
        dueDay: true,
        closingDay: true,
        expenses: { where: { userId, paidAt: null }, select: { amount: true } },
      },
      take: 30,
    }),
    prisma.goal.findMany({
      where: { userId },
      select: { name: true, target: true, current: true, monthly: true },
      take: 30,
    }),
    prisma.cofrinho.findMany({
      where: { userId, archivedAt: null },
      select: { name: true, balance: true, target: true },
      take: 30,
    }),
    prisma.subscription.count({ where: { userId, status: "ACTIVE" } }),
    prisma.debt.findMany({
      where: { userId, settledAt: null },
      select: { kind: true, counterpart: true, amount: true, dueDate: true },
      take: 30,
    }),
    prisma.category.findMany({
      where: { userId },
      select: { name: true, kind: true },
      orderBy: { name: "asc" },
      take: TOOL_LIMITS.listNames,
    }),
    prisma.tag.findMany({
      where: { userId },
      select: { name: true },
      orderBy: { name: "asc" },
      take: TOOL_LIMITS.listNames,
    }),
  ]);
  ctx.sources.push({ kind: "overview", count: accounts.length + cards.length });
  return {
    netWorth,
    accounts: accounts.map((a) => ({ ...a, balance: money(a.balance) })),
    cards: cards.map((c) => ({
      name: c.name,
      limit: money(c.creditLimit),
      openInvoice: round(c.expenses.reduce((s, e) => s + e.amount.toNumber(), 0)),
      dueDay: c.dueDay,
      closingDay: c.closingDay,
    })),
    goals: goals.map((g) => ({
      name: g.name,
      target: money(g.target),
      saved: money(g.current),
      monthly: money(g.monthly),
    })),
    cofrinhos: cofrinhos.map((c) => ({
      name: c.name,
      balance: money(c.balance),
      target: c.target ? money(c.target) : null,
    })),
    activeSubscriptions: subscriptions,
    debts: debts.map((d) => ({ ...d, amount: money(d.amount), dueDate: d.dueDate ? iso(d.dueDate) : null })),
    categories,
    tags: tags.map((t) => t.name),
  };
}

async function searchTransactions(ctx: ToolContext, input: z.infer<(typeof toolInputs)["search_transactions"]>) {
  const { userId } = ctx;
  const [category, tag, account] = await Promise.all([
    findCategory(userId, input.category),
    findTag(userId, input.tag),
    findAccount(userId, input.account),
  ]);
  const failed = lookupError(category, tag, account);
  if (failed) return failed;
  const ids = {
    categoryId: category.ok ? category.id : undefined,
    tagId: tag.ok ? tag.id : undefined,
    accountId: account.ok ? account.id : undefined,
  };
  const where = transactionWhere(userId, { ...input, ...ids });
  const take = input.limit ?? TOOL_LIMITS.defaultRows;
  const [rows, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      orderBy: { date: "desc" },
      take,
      select: {
        date: true,
        description: true,
        amount: true,
        kind: true,
        category: { select: { name: true } },
        account: { select: { name: true } },
        merchant: { select: { name: true } },
        tags: { select: { name: true } },
      },
    }),
    prisma.transaction.aggregate({ where, _sum: { amount: true }, _count: true }),
  ]);
  ctx.sources.push({
    kind: "transactions",
    count: total._count,
    from: input.from,
    to: input.to,
    href:
      input.kind || (input.text && input.merchant)
        ? undefined
        : statementHref({ from: input.from, to: input.to, q: input.text ?? input.merchant, ...ids }),
  });
  return {
    count: total._count,
    sum: money(total._sum.amount),
    shown: rows.map((r) => ({
      date: iso(r.date),
      description: clip(r.description),
      amount: money(r.amount),
      kind: r.kind,
      category: r.category?.name ?? null,
      merchant: r.merchant?.name ?? null,
      tags: r.tags.map((t) => t.name),
      account: r.account.name,
    })),
    truncated: total._count > rows.length,
  };
}

async function searchCardExpenses(ctx: ToolContext, input: z.infer<(typeof toolInputs)["search_card_expenses"]>) {
  const { userId } = ctx;
  const [category, tag, card] = await Promise.all([
    findCategory(userId, input.category),
    findTag(userId, input.tag),
    findCard(userId, input.card),
  ]);
  const failed = lookupError(category, tag, card);
  if (failed) return failed;
  const ids = {
    categoryId: category.ok ? category.id : undefined,
    tagId: tag.ok ? tag.id : undefined,
    cardId: card.ok ? card.id : undefined,
  };
  const where = cardExpenseWhere(userId, { ...input, ...ids });
  const take = input.limit ?? TOOL_LIMITS.defaultRows;
  const [rows, total] = await Promise.all([
    prisma.cardExpense.findMany({
      where,
      orderBy: { date: "desc" },
      take,
      select: {
        date: true,
        description: true,
        amount: true,
        paidAt: true,
        card: { select: { name: true } },
        category: { select: { name: true } },
        merchant: { select: { name: true } },
        tags: { select: { name: true } },
      },
    }),
    prisma.cardExpense.aggregate({ where, _sum: { amount: true }, _count: true }),
  ]);
  ctx.sources.push({ kind: "cardExpenses", count: total._count, from: input.from, to: input.to });
  return {
    count: total._count,
    sum: money(total._sum.amount),
    shown: rows.map((r) => ({
      date: iso(r.date),
      description: clip(r.description),
      amount: money(r.amount),
      card: r.card.name,
      category: r.category?.name ?? null,
      merchant: r.merchant?.name ?? null,
      tags: r.tags.map((t) => t.name),
      paid: r.paidAt != null,
    })),
    truncated: total._count > rows.length,
  };
}

async function aggregateSpending(ctx: ToolContext, input: z.infer<(typeof toolInputs)["aggregate_spending"]>) {
  const { userId } = ctx;
  const [category, tag] = await Promise.all([findCategory(userId, input.category), findTag(userId, input.tag)]);
  const failed = lookupError(category, tag);
  if (failed) return failed;
  const filters = {
    ...input,
    categoryId: category.ok ? category.id : undefined,
    tagId: tag.ok ? tag.id : undefined,
  };
  const { rows, truncated } = await loadSpendingRows(userId, filters, input.source ?? "all");
  const { groups, others } = groupSpending(rows, input.groupBy);
  ctx.sources.push({ kind: "spending", count: rows.length, from: input.from, to: input.to });
  return {
    total: round(rows.reduce((sum, row) => sum + row.amount, 0)),
    count: rows.length,
    groupBy: input.groupBy,
    groups,
    others,
    truncated,
  };
}

async function monthlyCashflow(ctx: ToolContext, { months }: { months: number }) {
  const now = new Date(`${ctx.today}T00:00:00Z`);
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
  const rows = await prisma.transaction.groupBy({
    by: ["date", "kind"],
    where: { userId: ctx.userId, kind: { in: ["ENTRADA", "SAIDA"] }, date: { gte: start } },
    _sum: { amount: true },
    _count: true,
  });
  const buckets = new Map<string, { income: number; expense: number }>();
  for (let i = 0; i < months; i++) {
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
    buckets.set(iso(d).slice(0, 7), { income: 0, expense: 0 });
  }
  let count = 0;
  for (const row of rows) {
    const bucket = buckets.get(iso(row.date).slice(0, 7));
    if (!bucket) continue;
    count += row._count;
    const value = row._sum.amount?.toNumber() ?? 0;
    if (value >= 0) bucket.income += value;
    else bucket.expense += -value;
  }
  ctx.sources.push({ kind: "cashflow", count, from: iso(start), to: ctx.today });
  return [...buckets].map(([month, b]) => ({
    month,
    income: round(b.income),
    expense: round(b.expense),
    balance: round(b.income - b.expense),
  }));
}

async function listBudgets(ctx: ToolContext, { month }: { month?: string }) {
  const fallback: YearMonth = { y: Number(ctx.today.slice(0, 4)), m: Number(ctx.today.slice(5, 7)) };
  const data = await getBudgets(ctx.userId, parseMonthKey(month, fallback));
  ctx.sources.push({ kind: "budgets", count: data.budgets.length });
  return {
    month: `${data.month.y}-${String(data.month.m).padStart(2, "0")}`,
    totalLimit: round(data.totalLimit),
    totalSpent: round(data.totalSpent),
    budgets: data.budgets.slice(0, TOOL_LIMITS.listNames).map((b) => ({
      category: b.categoryName,
      limit: round(b.limit),
      spent: round(b.spent),
      remaining: round(b.remaining),
      pct: Math.round(b.pct),
      status: b.status,
    })),
  };
}

async function upcomingBills(ctx: ToolContext, { days }: { days?: number }) {
  const { userId, today } = ctx;
  const horizon = addDays(today, days ?? 30);
  const [entries, subscriptions] = await Promise.all([
    prisma.recurringEntry.findMany({
      where: { userId, endedAt: null, account: { userId, archivedAt: null } },
      select: {
        description: true,
        amount: true,
        kind: true,
        frequency: true,
        anchorDay: true,
        startDate: true,
        endDate: true,
        maxOccurrences: true,
        resumeOn: true,
        occurrences: { where: { userId }, select: { dueDate: true } },
      },
      take: 200,
    }),
    prisma.subscription.findMany({
      where: { userId, status: "ACTIVE", nextChargeDate: { lte: new Date(`${horizon}T00:00:00Z`) } },
      select: {
        name: true,
        amount: true,
        intervalUnit: true,
        intervalCount: true,
        billingDay: true,
        nextChargeDate: true,
        introKind: true,
        introAmount: true,
        introEndsAt: true,
      },
      take: 200,
    }),
  ]);
  const items: { date: string; description: string; amount: number; kind: "pay" | "receive"; source: string }[] = [];
  for (const entry of entries) {
    if (entry.kind === "MOVIMENTACAO") continue;
    const rule = toRule(entry);
    const resolved = new Set(entry.occurrences.map(({ dueDate }) => iso(dueDate)));
    for (const date of pendingOccurrences(rule, resolved, rule.startDate, horizon, 24)) {
      items.push({
        date,
        description: clip(entry.description),
        amount: money(entry.amount),
        kind: entry.kind === "ENTRADA" ? "receive" : "pay",
        source: "bill",
      });
    }
  }
  for (const sub of subscriptions) {
    const charges = projectCharges(
      {
        amount: sub.amount.toNumber(),
        intervalUnit: sub.intervalUnit as IntervalUnit,
        intervalCount: sub.intervalCount,
        billingDay: sub.billingDay,
        nextChargeDate: iso(sub.nextChargeDate),
        introKind: sub.introKind,
        introAmount: sub.introAmount?.toNumber() ?? null,
        introEndsAt: sub.introEndsAt ? iso(sub.introEndsAt) : null,
      },
      "0000-01-01",
      horizon,
      12,
    );
    for (const charge of charges) {
      items.push({
        date: charge.date,
        description: sub.name,
        amount: round(charge.amount),
        kind: "pay",
        source: "subscription",
      });
    }
  }
  items.sort((a, b) => a.date.localeCompare(b.date));
  const shown = cap(items, TOOL_LIMITS.bills);
  ctx.sources.push({ kind: "bills", count: items.length, from: today, to: horizon });
  return {
    today,
    horizon,
    totalToPay: round(items.filter((i) => i.kind === "pay").reduce((s, i) => s + i.amount, 0)),
    totalToReceive: round(items.filter((i) => i.kind === "receive").reduce((s, i) => s + i.amount, 0)),
    items: shown.rows.map((item) => ({ ...item, overdue: item.date < today })),
    truncated: shown.truncated,
  };
}

async function listSubscriptions(ctx: ToolContext, input: { status?: "ACTIVE" | "CANCELED" | "ALL"; since?: string }) {
  const { userId } = ctx;
  const status = input.status ?? "ACTIVE";
  const since = input.since ?? addDays(ctx.today, -365);
  const rows = await prisma.subscription.findMany({
    where: { userId, ...(status === "ALL" ? {} : { status }) },
    orderBy: { name: "asc" },
    take: TOOL_LIMITS.subscriptions + 1,
    select: {
      name: true,
      plan: true,
      amount: true,
      intervalUnit: true,
      intervalCount: true,
      nextChargeDate: true,
      status: true,
      canceledAt: true,
      charges: {
        where: { userId, dueDate: { gte: new Date(`${since}T00:00:00Z`) } },
        orderBy: { dueDate: "desc" },
        take: TOOL_LIMITS.charges,
        select: { dueDate: true, amount: true },
      },
    },
  });
  const shown = cap(rows, TOOL_LIMITS.subscriptions);
  ctx.sources.push({ kind: "subscriptions", count: shown.rows.length, from: since, to: ctx.today });
  return {
    since,
    subscriptions: shown.rows.map((row) => {
      const charges = [...row.charges].reverse().map((c) => ({ date: iso(c.dueDate), amount: money(c.amount) }));
      const first = charges[0]?.amount ?? null;
      const current = money(row.amount);
      return {
        name: row.name,
        plan: row.plan,
        status: row.status,
        currentAmount: current,
        interval: `${row.intervalCount} ${row.intervalUnit}`,
        nextChargeDate: row.status === "ACTIVE" ? iso(row.nextChargeDate) : null,
        canceledAt: row.canceledAt ? iso(row.canceledAt) : null,
        charges,
        firstChargeInPeriod: first,
        changeSinceFirst: first == null ? null : round(current - first),
      };
    }),
    truncated: shown.truncated,
  };
}

async function cashProjection(ctx: ToolContext) {
  const data = await getCashProjection(ctx.userId);
  const commitments = cap(data.commitments, TOOL_LIMITS.commitments);
  const incomes = cap(data.incomes, TOOL_LIMITS.commitments);
  const committedCents = data.commitments.reduce((sum, item) => sum + item.amountCents, 0);
  const incomeCents = data.incomes.reduce((sum, item) => sum + item.amountCents, 0);
  ctx.sources.push({
    kind: "projection",
    count: data.commitments.length + data.incomes.length,
    from: data.today,
    to: data.endDay,
  });
  return {
    today: data.today,
    until: data.endDay,
    untilReason: data.endSource,
    balanceNow: data.balanceCents / 100,
    committedUntil: committedCents / 100,
    expectedIncomeUntil: incomeCents / 100,
    freeAfterCommitments: (data.balanceCents - committedCents + incomeCents) / 100,
    accounts: data.accountCount,
    limitedCoverage: data.limitedCoverage,
    commitments: commitments.rows.map((item) => ({
      name: clip(item.label),
      amount: item.amountCents / 100,
      date: item.day,
      type: item.kind,
      estimated: item.confidence === "estimated",
    })),
    expectedIncome: incomes.rows.map((item) => ({
      name: clip(item.label),
      amount: item.amountCents / 100,
      date: item.day,
    })),
    truncated: commitments.truncated || incomes.truncated,
  };
}

type Runner<N extends FinanceToolName> = (ctx: ToolContext, input: z.infer<(typeof toolInputs)[N]>) => Promise<unknown>;

export const financeToolSpecs: { [N in FinanceToolName]: { description: string; run: Runner<N> } } = {
  get_overview: {
    description:
      "Current snapshot: net worth split, bank accounts with balances, credit cards with open invoice and limit, goals, savings boxes (cofrinhos), number of active subscriptions, pending debts, and the names of the user's categories and tags.",
    run: (ctx) => overview(ctx),
  },
  search_transactions: {
    description:
      "Bank account entries in a date range with optional filters (text, merchant, category, tag, account, kind). Returns the total count and signed sum of every match plus the most recent rows. Negative amounts are money out.",
    run: searchTransactions,
  },
  search_card_expenses: {
    description:
      "Credit card purchases in a date range with optional filters (text, merchant, category, tag, card). Returns the total count and sum of every match plus the most recent rows.",
    run: searchCardExpenses,
  },
  aggregate_spending: {
    description: `Spending totals grouped by category, merchant, month, tag or account/card in a date range. Spending is bank account outflows (kind SAIDA, excluding transfers and "${INVOICE_PAYMENT_PREFIX}" invoice payments) plus credit card purchases, so nothing is counted twice. A null key means uncategorized or untagged. Use it for averages and comparisons.`,
    run: aggregateSpending,
  },
  monthly_cashflow: {
    description:
      "Bank account income, spending and balance per calendar month for the last N months, including the current one.",
    run: monthlyCashflow,
  },
  list_budgets: {
    description:
      "Monthly budgets per category with limit, spent, remaining, percent used and status (ok, warning, over).",
    run: listBudgets,
  },
  list_upcoming_bills: {
    description:
      "Upcoming recurring bills, expected income and subscription charges from today until the horizon, with totals to pay and to receive. Overdue unconfirmed bills are included.",
    run: upcomingBills,
  },
  list_subscriptions: {
    description:
      "Subscriptions with their current price and their charge history since a date, so you can tell which ones went up.",
    run: listSubscriptions,
  },
  cash_projection: {
    description:
      "Cash projection until the next expected salary: current balance across accounts, commitments due before then (bills, subscriptions, card invoices), expected recurring income and what is left after them. Use it for questions like whether a purchase is affordable.",
    run: cashProjection,
  },
};

export const FINANCE_TOOL_NAMES = Object.keys(toolInputs) as FinanceToolName[];

export async function runFinanceTool(ctx: ToolContext, name: string, raw: unknown) {
  if (!(FINANCE_TOOL_NAMES as string[]).includes(name)) return { ok: false as const, error: `Unknown tool ${name}` };
  const tool = name as FinanceToolName;
  const parsed = toolInputs[tool].safeParse(raw ?? {});
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues.map((i) => i.message).join("; ") };
  const run = financeToolSpecs[tool].run as (ctx: ToolContext, input: unknown) => Promise<unknown>;
  return { ok: true as const, data: await run(ctx, parsed.data) };
}
