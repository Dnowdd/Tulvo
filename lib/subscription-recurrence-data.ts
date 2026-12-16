import "server-only";

import { isoDay, todayUtc } from "@/lib/dates";
import { merchantSelect, toMerchantDTO, type MerchantRow } from "@/lib/merchants/data";
import { normalizeText } from "@/lib/merchants/match";
import type { MerchantDTO } from "@/lib/merchants/types";
import { cardSourceVersion } from "@/lib/pluggy/card-source-version";
import { readPluggyInvoiceEvidence } from "@/lib/pluggy/invoice-evidence";
import { possibleInvoicePayment } from "@/lib/pluggy/sync-review";
import { prisma } from "@/lib/prisma";
import {
  findSubscriptionRecurrences,
  recurrenceDescriptionKey,
  type RecurrenceSuggestion,
  type SubscriptionRecurrenceRow,
} from "@/lib/subscription-recurrence";

const DAYS = 1_120;
const MAX_LEDGER_ROWS = 5_000;
const DAY_MS = 86_400_000;
const INSTALLMENT = /\b(?:parc(?:ela(?:do)?|elamento)?|installments?)\b|\b\d{1,3}\s*(?:\/|\bde\b)\s*\d{1,3}\b/i;
const NON_PURCHASE =
  /\b(?:ajuste[s]?|anuidade[s]?|cashback|devolucao|encargo[s]?|estorno[s]?|juros|reembolso[s]?|refund[s]?|saque[s]?|tarifa[s]?|provisorio[s]?|pre autorizacao)\b/;
const NON_SUBSCRIPTION_DEBIT =
  /^(?:aporte|resgate|aplicacao|transferencia|deposito em cofrinho|pagamento de emprestimo|liquidacao de divida)\b/;

type Expense = {
  id: string;
  date: Date;
  description: string;
  amount: { toNumber(): number };
  category: { id: string; userId: string } | null;
  merchant: MerchantRow | null;
  subscriptionCharge: { userId: string; subscriptionId: string; subscription: { userId: string } } | null;
};

type Existing = {
  id: string;
  name: string;
  plan: string | null;
  merchantId: string | null;
  accountId: string | null;
  cardId: string | null;
  amount: Expense["amount"];
  billingDay: number;
  intervalUnit: RecurrenceSuggestion["intervalUnit"];
  intervalCount: number;
  nextChargeDate: Date;
  introEndsAt: Date | null;
};

export type SubscriptionRecurrences = {
  suggestions: (RecurrenceSuggestion & { merchant: MerchantDTO | null })[];
  priceChanges: { subscriptionId: string; amountCents: number; day: string }[];
};

const expenseSelect = {
  id: true,
  date: true,
  description: true,
  amount: true,
  category: { select: { id: true, userId: true } },
  merchant: { select: merchantSelect },
  subscriptionCharge: { select: { userId: true, subscriptionId: true, subscription: { select: { userId: true } } } },
} as const;

function expenseRow(
  userId: string,
  sourceKind: SubscriptionRecurrenceRow["sourceKind"],
  source: { id: string; name: string },
  expense: Expense,
  merchants: Map<string, MerchantDTO>,
): SubscriptionRecurrenceRow | null {
  const amountCents = Math.round(expense.amount.toNumber() * (sourceKind === "bank" ? -100 : 100));
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return null;
  const merchant =
    expense.merchant && (expense.merchant.userId == null || expense.merchant.userId === userId)
      ? toMerchantDTO(expense.merchant)
      : null;
  if (merchant) merchants.set(merchant.id, merchant);
  const charge = expense.subscriptionCharge;
  return {
    id: expense.id,
    sourceKind,
    sourceId: source.id,
    sourceName: source.name,
    amountCents,
    day: isoDay(expense.date),
    description: expense.description,
    merchantId: merchant?.id ?? null,
    merchantName: merchant?.name ?? null,
    categoryId: expense.category?.userId === userId ? expense.category.id : null,
    subscriptionId: charge?.userId === userId && charge.subscription.userId === userId ? charge.subscriptionId : null,
  };
}

function excludedDescription(description: string, kind: "bank" | "card") {
  const normalized = normalizeText(description);
  return (
    possibleInvoicePayment(description) ||
    NON_PURCHASE.test(normalized) ||
    (kind === "bank" ? NON_SUBSCRIPTION_DEBIT.test(normalized) : INSTALLMENT.test(description))
  );
}

function knownIneligibleCardIds(
  links: {
    creditCardId: string | null;
    itemId: string;
    providerAccountId: string;
    billReconciliationSnapshot: unknown;
  }[],
) {
  const result = new Map<string, Set<string>>();
  for (const link of links) {
    if (!link.creditCardId) continue;
    const evidence = readPluggyInvoiceEvidence(link.billReconciliationSnapshot, link);
    const excluded = new Set<string>();
    const observedPosted = new Set(
      evidence?.pending?.posted.flatMap(({ externalId, sourcePluggyId }) => [externalId, `pluggy:${sourcePluggyId}`]),
    );
    for (const line of evidence?.rows ?? []) {
      observedPosted.add(line.externalId);
      observedPosted.add(`pluggy:${line.sourcePluggyId}`);
      if (line.kind === "purchase" && !line.installment) continue;
      excluded.add(line.externalId);
      excluded.add(`pluggy:${line.sourcePluggyId}`);
    }
    for (const line of evidence?.unbilledInstallments ?? []) {
      observedPosted.add(line.externalId);
      observedPosted.add(`pluggy:${line.sourcePluggyId}`);
      excluded.add(line.externalId);
      excluded.add(`pluggy:${line.sourcePluggyId}`);
    }
    for (const line of evidence?.pending?.rows ?? []) {
      if (observedPosted.has(line.externalId) || observedPosted.has(`pluggy:${line.sourcePluggyId}`)) continue;
      excluded.add(line.externalId);
      excluded.add(`pluggy:${line.sourcePluggyId}`);
    }
    result.set(link.creditCardId, excluded);
  }
  return result;
}

function ineligibleCardPurchase(
  row: SubscriptionRecurrenceRow,
  identity: {
    creditCardId: string;
    externalId: string;
    sourcePluggyId: string | null;
    sourceVersion: string | null;
  } | null,
  excluded: Set<string> | undefined,
) {
  if (!identity || identity.creditCardId !== row.sourceId) return false;
  const { externalId, sourcePluggyId, sourceVersion } = identity;
  if (excluded?.has(externalId) || (sourcePluggyId && excluded?.has(`pluggy:${sourcePluggyId}`))) return true;
  if (!sourceVersion) return false;
  const signature = { externalId, date: row.day, description: row.description, amountCents: row.amountCents };
  return (
    sourceVersion.startsWith("notice:") ||
    sourceVersion === cardSourceVersion({ ...signature, installment: true }) ||
    sourceVersion === cardSourceVersion({ ...signature, issue: "refund" })
  );
}

function sameCadence(existing: Existing, candidate: RecurrenceSuggestion) {
  if (existing.intervalUnit !== candidate.intervalUnit || existing.intervalCount !== candidate.intervalCount)
    return false;
  const estimated = new Date(candidate.estimatedNextDay);
  if (existing.intervalUnit === "WEEK") {
    const cycle = existing.intervalCount * 7;
    const gap = (Math.abs(existing.nextChargeDate.getTime() - estimated.getTime()) / DAY_MS) % cycle;
    return Math.min(gap, cycle - gap) <= 1;
  }
  const months =
    (existing.nextChargeDate.getUTCFullYear() - estimated.getUTCFullYear()) * 12 +
    existing.nextChargeDate.getUTCMonth() -
    estimated.getUTCMonth();
  const cycle = existing.intervalCount * (existing.intervalUnit === "YEAR" ? 12 : 1);
  return months % cycle === 0 && Math.abs(existing.billingDay - candidate.billingDay) <= 3;
}

function matchingSubscription(
  existing: Existing,
  candidate: RecurrenceSuggestion,
  charges: SubscriptionRecurrenceRow[],
  linked: SubscriptionRecurrenceRow[],
) {
  if (
    candidate.sourceKind === "card" ? existing.cardId !== candidate.sourceId : existing.accountId !== candidate.sourceId
  )
    return false;
  if (
    !sameCadence(existing, candidate) ||
    (existing.merchantId && candidate.merchantId && existing.merchantId !== candidate.merchantId)
  )
    return false;

  const names = new Set(charges.map(({ description }) => recurrenceDescriptionKey(description)));
  const name = recurrenceDescriptionKey(existing.name);
  const plan = recurrenceDescriptionKey(existing.plan ?? "");
  const provenName = [...names].every((description) =>
    linked.some(
      (row) =>
        row.sourceKind === candidate.sourceKind &&
        row.sourceId === candidate.sourceId &&
        recurrenceDescriptionKey(row.description) === description,
    ),
  );
  const sameMerchant = existing.merchantId !== null && existing.merchantId === candidate.merchantId;
  const sameAmount = Math.round(existing.amount.toNumber() * 100) === candidate.amountCents;
  const savedSuggestionName =
    !plan && candidate.name.length > 60 && name === recurrenceDescriptionKey(candidate.name.slice(0, 60));
  const nameMatches =
    names.size === 1 &&
    (names.has(`${name} ${plan}`.trim()) || savedSuggestionName || (sameMerchant && sameAmount && names.has(name)));
  return names.size > 0 && (provenName || nameMatches);
}

function withoutDuplicates(
  candidates: RecurrenceSuggestion[],
  active: Existing[],
  rows: SubscriptionRecurrenceRow[],
  merchants: Map<string, MerchantDTO>,
  today: string,
): SubscriptionRecurrences {
  const byRow = new Map(rows.map((row) => [`${row.sourceKind}:${row.id}`, row]));
  const linked = new Map<string, SubscriptionRecurrenceRow[]>();
  for (const row of rows) {
    if (!row.subscriptionId) continue;
    const charges = linked.get(row.subscriptionId) ?? [];
    charges.push(row);
    linked.set(row.subscriptionId, charges);
  }
  const matches = candidates.map((candidate) => {
    const charges = candidate.charges.flatMap(({ id }) => byRow.get(`${candidate.sourceKind}:${id}`) ?? []);
    const matched = active.filter((item) => matchingSubscription(item, candidate, charges, linked.get(item.id) ?? []));
    return { candidate, charges, matched };
  });
  const uniqueCounts = new Map<string, number>();
  for (const { matched } of matches) {
    for (const { id } of matched) uniqueCounts.set(id, (uniqueCounts.get(id) ?? 0) + 1);
  }
  const suggestions: SubscriptionRecurrences["suggestions"] = [];
  const changes = new Map<string, SubscriptionRecurrences["priceChanges"][number]>();
  for (const item of active) {
    const configured = Math.round(item.amount.toNumber() * 100);
    const introEnd = item.introEndsAt ? isoDay(item.introEndsAt) : null;
    const charges = (linked.get(item.id) ?? [])
      .filter(
        (row) =>
          (!introEnd || row.day >= introEnd) &&
          (row.sourceKind === "bank" ? row.sourceId === item.accountId : row.sourceId === item.cardId),
      )
      .sort((a, b) => b.day.localeCompare(a.day));
    const [last, prior] = charges;
    if (!last || !prior || last.day <= prior.day || last.amountCents === configured || prior.amountCents !== configured)
      continue;
    const cycle = item.intervalUnit === "WEEK" ? 7 : item.intervalUnit === "MONTH" ? 31 : 366;
    if (Date.parse(today) - Date.parse(last.day) > (cycle * item.intervalCount + 14) * DAY_MS) continue;
    changes.set(item.id, { subscriptionId: item.id, amountCents: last.amountCents, day: last.day });
  }
  for (const { candidate, charges, matched } of matches) {
    const [existing] = matched;
    if (!existing || matched.length !== 1 || uniqueCounts.get(existing.id) !== 1) {
      suggestions.push({ ...candidate, merchant: merchants.get(candidate.merchantId ?? "") ?? null });
      continue;
    }
    const configured = Math.round(existing.amount.toNumber() * 100);
    const latest = charges.reduce<string>((day, row) => (row.day > day ? row.day : day), "");
    const known = (linked.get(existing.id) ?? []).filter(
      (row) => row.sourceKind === candidate.sourceKind && row.sourceId === candidate.sourceId,
    );
    if (known.some((row) => row.day >= latest)) continue;
    if (candidate.amountCents === configured) {
      changes.delete(existing.id);
      continue;
    }
    const introEnd = existing.introEndsAt ? isoDay(existing.introEndsAt) : null;
    const names = new Set(charges.map(({ description }) => recurrenceDescriptionKey(description)));
    const priorObserved = charges.some(
      (row) => row.day < latest && (!introEnd || row.day >= introEnd) && row.amountCents === configured,
    );
    const hasPriorPrice =
      (candidate.previousAmountCents === configured && priorObserved) ||
      known.some(
        (row) =>
          (!introEnd || row.day >= introEnd) &&
          row.amountCents === configured &&
          names.has(recurrenceDescriptionKey(row.description)),
      );
    if (latest && (!introEnd || latest >= introEnd) && hasPriorPrice) {
      changes.set(existing.id, { subscriptionId: existing.id, amountCents: candidate.amountCents, day: latest });
    }
  }
  return { suggestions, priceChanges: [...changes.values()] };
}

export async function getSubscriptionRecurrences(userId: string): Promise<SubscriptionRecurrences> {
  const today = todayUtc();
  const date = { gte: new Date(today.getTime() - DAYS * DAY_MS), lte: today };
  const orderBy = [{ date: "desc" }, { id: "desc" }] as const;
  const [bank, cards, links, active] = await Promise.all([
    prisma.transaction.findMany({
      take: MAX_LEDGER_ROWS,
      where: {
        userId,
        date,
        account: { userId, archivedAt: null },
        amount: { lt: 0 },
        kind: "SAIDA",
        transferGroupId: null,
        cofrinhoMovement: { is: null },
        investmentMovementMatch: { is: null },
      },
      orderBy: [...orderBy],
      select: {
        ...expenseSelect,
        account: { select: { id: true, name: true } },
        statementImportIdentities: {
          where: { account: { userId }, sourceDescription: { not: null } },
          select: { accountId: true, sourceDescription: true },
          take: 3,
        },
      },
    }),
    prisma.cardExpense.findMany({
      take: MAX_LEDGER_ROWS,
      where: {
        userId,
        date,
        card: { userId, archivedAt: null },
        amount: { gt: 0 },
        adjustmentKind: null,
        originalExpenseId: null,
        adjustments: { none: { adjustmentKind: "refund" } },
      },
      orderBy: [...orderBy],
      select: {
        ...expenseSelect,
        card: { select: { id: true, name: true } },
        pluggyTransaction: {
          select: { creditCardId: true, externalId: true, sourcePluggyId: true, sourceVersion: true },
        },
      },
    }),
    prisma.pluggyLink.findMany({
      where: { userId, creditCard: { userId, archivedAt: null } },
      select: { creditCardId: true, itemId: true, providerAccountId: true, billReconciliationSnapshot: true },
    }),
    prisma.subscription.findMany({
      where: { userId, status: "ACTIVE" },
      select: {
        id: true,
        name: true,
        plan: true,
        merchantId: true,
        accountId: true,
        cardId: true,
        amount: true,
        billingDay: true,
        intervalUnit: true,
        intervalCount: true,
        nextChargeDate: true,
        introEndsAt: true,
      },
    }),
  ]);
  const settlements = bank.length
    ? await prisma.debt.findMany({
        where: { userId, settleTransactionId: { in: bank.map(({ id }) => id) } },
        select: { settleTransactionId: true },
      })
    : [];
  const settled = new Set(settlements.map(({ settleTransactionId }) => settleTransactionId));
  const excluded = knownIneligibleCardIds(links);
  const merchants = new Map<string, MerchantDTO>();
  const rows: SubscriptionRecurrenceRow[] = [];
  for (const expense of bank) {
    if (
      settled.has(expense.id) ||
      excludedDescription(expense.description, "bank") ||
      expense.statementImportIdentities.some(
        ({ accountId, sourceDescription }) =>
          accountId === expense.account.id &&
          sourceDescription !== null &&
          excludedDescription(sourceDescription, "bank"),
      )
    )
      continue;
    const row = expenseRow(userId, "bank", expense.account, expense, merchants);
    if (row) rows.push(row);
  }
  for (const expense of cards) {
    if (excludedDescription(expense.description, "card")) continue;
    const row = expenseRow(userId, "card", expense.card, expense, merchants);
    if (row && !ineligibleCardPurchase(row, expense.pluggyTransaction, excluded.get(expense.card.id))) rows.push(row);
  }
  const day = isoDay(today);
  return withoutDuplicates(
    findSubscriptionRecurrences(
      rows.filter(({ subscriptionId }) => !subscriptionId),
      day,
    ),
    active,
    rows,
    merchants,
    day,
  );
}
