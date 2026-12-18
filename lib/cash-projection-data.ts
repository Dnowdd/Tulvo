import "server-only";

import { isoDay, parseDay } from "@/lib/dates";
import { normalizeText } from "@/lib/merchants/match";
import { readPluggyInvoiceEvidence } from "@/lib/pluggy/invoice-evidence";
import { pluggyToday } from "@/lib/pluggy/statement";
import { prisma } from "@/lib/prisma";
import { projectRecurringCashFlow, type CashIncome } from "@/lib/cash-projection-recurring";
import { toRule } from "@/lib/recurring-post";
import { addInterval, daysBetween, projectCharges } from "@/lib/subscription-schedule";
import {
  cardDueDay,
  projectCardCommitments,
  type CashCommitment,
  type ProjectionCard,
} from "@/lib/cash-projection-cards";

const MAX_DAYS = 90;
const DEFAULT_DAYS = 30;
const MAX_CARD_EXPENSES = 5_000;
const MAX_BANK_EXPENSES = 5_000;
const MAX_SALARY_CANDIDATES = 250;
const SALARY = /\b(?:salario|salary|pagamento de folha|folha de pagamento|payroll)\b/;
const NON_REGULAR_SALARY =
  /\b(?:antecipacao|adiantamento|bonus|decimo|13\s?o|13\s+salario|ferias|rescisao|reembolso|estorno)\b/;

type Salary = { accountId: string; day: string; description: string; amountCents: number };
type RecordedDebit = {
  id: string;
  sourceKind: "bank" | "card";
  sourceId: string;
  day: string;
  description: string;
  amountCents: number;
  registered: boolean;
};
type ScheduledDebit = {
  id: string;
  name: string;
  statementName: string;
  amountCents: number;
  day: string;
  dueDay: string;
  sourceKind: "bank" | "card";
  sourceId: string | null;
};

export type CashProjection = {
  today: string;
  endDay: string;
  latestDay: string;
  endSource: "salary" | "manual" | "default";
  balanceCents: number;
  accountCount: number;
  limitedCoverage: boolean;
  commitments: CashCommitment[];
  incomes: CashIncome[];
};

function shift(day: string, offset: number) {
  const date = parseDay(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return isoDay(date);
}

function monthIndex(day: string) {
  const date = parseDay(day);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

function cents(value: { toNumber(): number }) {
  return Math.round(value.toNumber() * 100);
}

function inferNextSalary(rows: Salary[], today: string) {
  const groups = new Map<string, Salary[]>();
  for (const row of rows) {
    const description = normalizeText(row.description);
    if (!SALARY.test(description) || NON_REGULAR_SALARY.test(description) || row.amountCents <= 0) continue;
    const employer = description
      .replace(/\b\d+\b/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const key = JSON.stringify([row.accountId, employer]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  const candidates: string[] = [];
  for (const group of groups.values()) {
    const [latest, middle, oldest] = group.sort((a, b) => b.day.localeCompare(a.day));
    if (!oldest || daysBetween(latest.day, today) > 40) continue;
    const month = monthIndex(latest.day);
    if (month - monthIndex(middle.day) !== 1 || month - monthIndex(oldest.day) !== 2) continue;
    if (group.slice(3).some((row) => monthIndex(row.day) >= month - 2)) continue;
    const prices = [latest, middle, oldest].map(({ amountCents }) => amountCents);
    if (Math.max(...prices) > Math.min(...prices) * 1.25) continue;

    let anchor: number | null = null;
    let minError = Infinity;
    for (let day = 1; day <= 31; day++) {
      const errors = [latest, middle, oldest].map((row) =>
        Math.abs(daysBetween(addInterval(row.day, "MONTH", 0, day), row.day)),
      );
      if (errors.some((error) => error > 3)) continue;
      const sum = errors.reduce((total, error) => total + error, 0);
      if (sum < minError) {
        minError = sum;
        anchor = day;
      }
    }
    if (anchor === null) continue;
    const next = addInterval(latest.day, "MONTH", 1, anchor);
    if (next >= today && daysBetween(today, next) <= 35) candidates.push(next);
  }
  return candidates.length === 1 ? candidates[0] : null;
}

function validRequestedDay(value: string | undefined, today: string, latestDay: string): value is string {
  return Boolean(
    value &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value >= today &&
    value <= latestDay &&
    new Date(value).toJSON()?.slice(0, 10) === value,
  );
}

function recordedOccurrences(scheduled: ScheduledDebit[], recorded: RecordedDebit[]) {
  const matches = new Map<string, RecordedDebit[]>();
  const counts = new Map<string, number>();
  const key = ({ sourceKind, sourceId, day, amountCents }: ScheduledDebit | RecordedDebit) =>
    JSON.stringify([sourceKind, sourceId, day, amountCents]);
  const byEvidence = new Map<string, RecordedDebit[]>();
  for (const row of recorded) {
    const group = byEvidence.get(key(row)) ?? [];
    group.push(row);
    byEvidence.set(key(row), group);
  }
  for (const entry of scheduled) {
    if (!entry.sourceId) continue;
    const related = (byEvidence.get(key(entry)) ?? []).filter(
      (row) => normalizeText(row.description) === entry.statementName,
    );
    matches.set(entry.id, related);
    for (const { id } of related) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return new Set(
    [...matches].flatMap(([id, evidence]) => {
      const [first] = evidence;
      return evidence.length === 1 && !first.registered && counts.get(first.id) === 1 ? [id] : [];
    }),
  );
}

export async function getCashProjection(userId: string, requestedDay?: string): Promise<CashProjection> {
  const today = pluggyToday();
  const latestDay = shift(today, MAX_DAYS);
  const manual = validRequestedDay(requestedDay, today, latestDay);
  const recentDay = shift(today, -30);
  const [accounts, cardRows, salaries, subscriptions, bills] = await Promise.all([
    prisma.bankAccount.findMany({
      where: { userId, archivedAt: null },
      select: { id: true, balance: true },
    }),
    prisma.creditCard.findMany({
      where: { userId, archivedAt: null },
      select: {
        id: true,
        name: true,
        closingDay: true,
        dueDay: true,
        pluggyLink: {
          select: {
            userId: true,
            itemId: true,
            providerAccountId: true,
            billReconciliationSnapshot: true,
            settings: { select: { itemIds: true } },
          },
        },
      },
    }),
    manual
      ? []
      : prisma.transaction.findMany({
          where: {
            userId,
            account: { userId, archivedAt: null },
            kind: "ENTRADA",
            amount: { gt: 0 },
            transferGroupId: null,
            cofrinhoMovement: { is: null },
            investmentMovementMatch: { is: null },
            date: { gte: parseDay(shift(today, -125)), lte: parseDay(today) },
            OR: ["salar", "salár", "folha", "payroll"].map((part) => ({
              description: { contains: part, mode: "insensitive" },
            })),
          },
          select: { accountId: true, description: true, date: true, amount: true },
          orderBy: [{ date: "desc" }, { id: "asc" }],
          take: MAX_SALARY_CANDIDATES + 1,
        }),
    prisma.subscription.findMany({
      where: { userId, status: "ACTIVE", nextChargeDate: { lte: parseDay(latestDay) } },
      select: {
        id: true,
        name: true,
        plan: true,
        amount: true,
        intervalUnit: true,
        intervalCount: true,
        billingDay: true,
        nextChargeDate: true,
        introKind: true,
        introAmount: true,
        introEndsAt: true,
        cardId: true,
        accountId: true,
        charges: {
          where: { userId, dueDate: { gte: parseDay(recentDay), lte: parseDay(latestDay) } },
          select: { dueDate: true },
        },
      },
    }),
    prisma.recurringEntry.findMany({
      where: {
        userId,
        kind: { in: ["SAIDA", "ENTRADA", "MOVIMENTACAO"] },
        endedAt: null,
        startDate: { lte: parseDay(latestDay) },
      },
      select: {
        id: true,
        description: true,
        amount: true,
        kind: true,
        accountId: true,
        toAccountId: true,
        frequency: true,
        anchorDay: true,
        startDate: true,
        endDate: true,
        maxOccurrences: true,
        resumeOn: true,
        occurrences: { where: { dueDate: { gte: parseDay(recentDay) } }, select: { dueDate: true } },
      },
    }),
  ]);

  const activeAccountIds = new Set(accounts.map(({ id }) => id));
  const balanceCents = accounts.reduce((balance, account) => balance + cents(account.balance), 0);
  const salary =
    salaries.length <= MAX_SALARY_CANDIDATES
      ? inferNextSalary(
          salaries.flatMap((row) =>
            activeAccountIds.has(row.accountId)
              ? [{ ...row, day: isoDay(row.date), amountCents: cents(row.amount) }]
              : [],
          ),
          today,
        )
      : null;
  const endDay = manual ? requestedDay : (salary ?? shift(today, DEFAULT_DAYS));
  const recentExpenses = { gte: parseDay(recentDay), lte: parseDay(endDay) };
  const [cardExpenses, bankExpenses] = await Promise.all([
    cardRows.length
      ? prisma.cardExpense.findMany({
          where: {
            userId,
            card: { userId, archivedAt: null },
            OR: [
              { paidAt: null, date: { lte: parseDay(endDay) } },
              { paidAt: { gte: parseDay(shift(today, -125)) }, date: { lte: parseDay(endDay) } },
            ],
          },
          select: {
            id: true,
            cardId: true,
            description: true,
            date: true,
            amount: true,
            paidAt: true,
            adjustmentKind: true,
            pluggyTransaction: { select: { creditCardId: true, externalId: true, sourcePluggyId: true } },
            subscriptionCharge: { select: { id: true } },
          },
          orderBy: [{ paidAt: { sort: "asc", nulls: "first" } }, { date: "desc" }, { id: "asc" }],
          take: MAX_CARD_EXPENSES + 1,
        })
      : [],
    activeAccountIds.size && subscriptions.some((item) => item.accountId && activeAccountIds.has(item.accountId))
      ? prisma.transaction.findMany({
          where: {
            userId,
            accountId: { in: [...activeAccountIds] },
            kind: "SAIDA",
            amount: { lt: 0 },
            transferGroupId: null,
            cofrinhoMovement: { is: null },
            investmentMovementMatch: { is: null },
            date: recentExpenses,
          },
          select: {
            id: true,
            accountId: true,
            description: true,
            date: true,
            amount: true,
            subscriptionCharge: { select: { id: true } },
          },
          orderBy: [{ date: "desc" }, { id: "asc" }],
          take: MAX_BANK_EXPENSES + 1,
        })
      : [],
  ]);

  const cards: ProjectionCard[] = cardRows.map(({ pluggyLink, ...card }) => ({
    ...card,
    evidence:
      pluggyLink?.userId === userId && pluggyLink.settings.itemIds.includes(pluggyLink.itemId)
        ? readPluggyInvoiceEvidence(pluggyLink.billReconciliationSnapshot, pluggyLink)
        : null,
    expenses: [],
  }));
  const cardsById = new Map(cards.map((card) => [card.id, card]));
  const recorded: RecordedDebit[] = bankExpenses.slice(0, MAX_BANK_EXPENSES).map((row) => ({
    id: `bank:${row.id}`,
    sourceKind: "bank",
    sourceId: row.accountId,
    day: isoDay(row.date),
    description: row.description,
    amountCents: -cents(row.amount),
    registered: Boolean(row.subscriptionCharge),
  }));
  const cardLedger = new Set<string>();
  for (const row of cardExpenses.slice(0, MAX_CARD_EXPENSES)) {
    const card = cardsById.get(row.cardId);
    if (!card) continue;
    const identity = row.pluggyTransaction?.creditCardId === row.cardId ? row.pluggyTransaction : null;
    const day = isoDay(row.date);
    const amountCents = cents(row.amount);
    card.expenses.push({
      id: row.id,
      day,
      description: row.description,
      amountCents,
      paid: Boolean(row.paidAt),
      paidAt: row.paidAt?.toISOString() ?? null,
      externalId: identity?.externalId,
      sourcePluggyId: identity?.sourcePluggyId,
    });
    if (day > today) continue;
    if (identity?.externalId) cardLedger.add(`${card.id}:${identity.externalId}`);
    if (identity?.sourcePluggyId) cardLedger.add(`${card.id}:pluggy:${identity.sourcePluggyId}`);
    if (amountCents > 0 && !row.adjustmentKind) {
      recorded.push({
        id: `card:${row.id}`,
        sourceKind: "card",
        sourceId: row.cardId,
        day,
        description: row.description,
        amountCents,
        registered: Boolean(row.subscriptionCharge),
      });
    }
  }

  const {
    commitments,
    representedInvoices,
    limitedCoverage: limitedCards,
  } = projectCardCommitments(cards, today, endDay);
  for (const card of cards) {
    const covered = representedInvoices.get(card.id);
    const bills = new Map((card.evidence?.bills ?? []).map((bill) => [bill.id, bill.dueDate.slice(0, 7)]));
    for (const line of card.evidence?.rows ?? []) {
      const month = bills.get(line.billId);
      if (
        !month ||
        !covered?.has(month) ||
        line.kind !== "purchase" ||
        line.date > today ||
        line.installment ||
        !line.amountCents ||
        line.amountCents <= 0
      )
        continue;
      if (cardLedger.has(`${card.id}:${line.externalId}`) || cardLedger.has(`${card.id}:pluggy:${line.sourcePluggyId}`))
        continue;
      recorded.push({
        id: `provider:${card.id}:${line.externalId}`,
        sourceKind: "card",
        sourceId: card.id,
        day: line.date,
        description: line.description,
        amountCents: line.amountCents,
        registered: false,
      });
    }
  }

  const scheduled: ScheduledDebit[] = [];
  for (const subscription of subscriptions) {
    const card = subscription.cardId ? cardsById.get(subscription.cardId) : null;
    if ((subscription.cardId && !card) || (subscription.accountId && !activeAccountIds.has(subscription.accountId)))
      continue;
    if (subscription.intervalCount < 1 || subscription.billingDay < 1 || subscription.billingDay > 31) continue;
    const nextChargeDate = isoDay(subscription.nextChargeDate);
    const charges = projectCharges(
      {
        ...subscription,
        amount: cents(subscription.amount) / 100,
        introAmount: subscription.introAmount === null ? null : cents(subscription.introAmount) / 100,
        introEndsAt: subscription.introEndsAt ? isoDay(subscription.introEndsAt) : null,
        nextChargeDate,
      },
      nextChargeDate < today && nextChargeDate >= recentDay ? nextChargeDate : today,
      endDay,
    );
    const completed = new Set(subscription.charges.map(({ dueDate }) => isoDay(dueDate)));
    for (const { date, amount } of charges) {
      if (completed.has(date) || amount <= 0 || (date < today && date !== nextChargeDate)) continue;
      const dueDay = card ? cardDueDay(date, card.closingDay, card.dueDay) : date;
      if (dueDay > endDay) continue;
      scheduled.push({
        id: `subscription:${subscription.id}:${date}`,
        name: subscription.name,
        statementName: normalizeText(`${subscription.name} ${subscription.plan ?? ""}`),
        amountCents: Math.round(amount * 100),
        day: date,
        dueDay,
        sourceKind: card ? "card" : "bank",
        sourceId: card?.id ?? subscription.accountId,
      });
    }
  }

  const coveredSubscriptions = recordedOccurrences(scheduled, recorded);
  for (const charge of scheduled) {
    if (coveredSubscriptions.has(charge.id)) continue;
    commitments.push({
      id: charge.id,
      label: charge.name,
      day: charge.dueDay,
      amountCents: charge.amountCents,
      confidence: "estimated",
      kind: "subscription",
      ...(charge.sourceKind === "card" && charge.sourceId ? { cardId: charge.sourceId } : {}),
    });
  }
  const recurring = projectRecurringCashFlow(
    bills.map((bill) => ({
      id: bill.id,
      description: bill.description,
      amountCents: cents(bill.amount),
      kind: bill.kind,
      accountId: bill.accountId,
      toAccountId: bill.toAccountId,
      rule: toRule(bill),
      resolved: new Set(bill.occurrences.map(({ dueDate }) => isoDay(dueDate))),
    })),
    activeAccountIds,
    { from: recentDay, to: endDay, incomeFrom: today, incomeTo: !manual && salary ? shift(endDay, -1) : endDay },
  );
  commitments.push(...recurring.outflows);
  return {
    today,
    endDay,
    latestDay,
    endSource: manual ? "manual" : salary ? "salary" : "default",
    balanceCents,
    accountCount: accounts.length,
    limitedCoverage:
      Boolean(limitedCards) || cardExpenses.length > MAX_CARD_EXPENSES || bankExpenses.length > MAX_BANK_EXPENSES,
    commitments: commitments.sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id)),
    incomes: recurring.incomes.sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id)),
  };
}
