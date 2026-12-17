import type { PluggyInvoiceBill, PluggyInvoiceEvidence } from "./pluggy/invoice-evidence";
import { reconcilePluggyInvoice, reportedInvoiceOptions } from "./pluggy/invoice-reconciliation";
import { buildPluggyInstallments } from "./pluggy/installments";
import { pluggyToday } from "./pluggy/statement";
import { normalizeCardDescription } from "./pluggy/sync-review";
import { addInterval, daysBetween } from "./subscription-schedule";

export type CashCommitment = {
  id: string;
  label: string;
  day: string;
  amountCents: number;
  confidence: "confirmed" | "estimated";
  kind: "invoice" | "installment" | "subscription" | "bill";
  cardId?: string;
};

export type ProjectionCard = {
  id: string;
  name: string;
  closingDay: number;
  dueDay: number;
  evidence: PluggyInvoiceEvidence | null;
  expenses: {
    id: string;
    day: string;
    description: string;
    amountCents: number;
    paid: boolean;
    paidAt?: string | null;
    externalId?: string | null;
    sourcePluggyId?: string | null;
  }[];
};

const MAX_EVIDENCE_AGE = 2;
const MAX_OVERDUE_DAYS = 120;

function month(day: string) {
  return day.slice(0, 7);
}

export function cardDueDay(chargeDay: string, closingDay: number, dueDay: number) {
  const anchor = `${month(chargeDay)}-01`;
  const close = addInterval(anchor, "MONTH", 0, closingDay);
  const offset = Number(chargeDay > close) + Number(dueDay < closingDay);
  return addInterval(anchor, "MONTH", offset, dueDay);
}

function aliases(row: { externalId?: string | null; sourcePluggyId?: string | null }) {
  return [row.externalId, row.sourcePluggyId && `pluggy:${row.sourcePluggyId}`].filter((id): id is string =>
    Boolean(id),
  );
}

function eligibleEvidence(evidence: PluggyInvoiceEvidence | null, today: string) {
  if (!evidence?.complete || !Number.isFinite(Date.parse(evidence.collectedAt))) return null;
  const age = daysBetween(pluggyToday(new Date(evidence.collectedAt)), today);
  return age >= 0 && age <= MAX_EVIDENCE_AGE ? evidence : null;
}

function paymentBalance(
  bill: PluggyInvoiceBill,
  evidence: PluggyInvoiceEvidence,
  expenses: ProjectionCard["expenses"],
  billOptions: ReturnType<typeof reportedInvoiceOptions>,
  today: string,
) {
  const selected = billOptions.find(({ id }) => id === bill.id)!;
  const { payment } = reconcilePluggyInvoice({
    bill: selected,
    bills: billOptions,
    evidence: {
      ...evidence,
      rows: [],
      bills: evidence.bills.map((bill) => ({
        ...bill,
        payments: bill.payments?.filter(({ date }) => date <= today) ?? null,
      })),
    },
    identities: [],
    local: [],
    localComplete: false,
  });
  const localAliases = new Map<string, ProjectionCard["expenses"][number]>();
  for (const expense of expenses.filter(({ paid }) => paid)) {
    for (const alias of aliases(expense)) localAliases.set(alias, expense);
  }
  const matched = new Map<string, number>();
  for (const line of evidence.rows) {
    if (line.billId !== bill.id || line.amountCents === null) continue;
    const exact = new Set(aliases(line).flatMap((alias) => localAliases.get(alias) ?? []));
    if (exact.size !== 1) continue;
    const paid = [...exact][0];
    if (paid.amountCents === line.amountCents) matched.set(paid.id, paid.amountCents);
  }
  const localPaid = [...matched.values()].reduce((total, value) => total + value, 0);
  const localRemaining = Math.max(0, bill.totalCents + (payment.chargesCents ?? 0) - Math.max(0, localPaid));
  if (localRemaining === 0) return { amountCents: 0, known: true };
  if (payment.remainingCents !== null) {
    return {
      amountCents: localPaid > 0 ? Math.min(localRemaining, payment.remainingCents) : payment.remainingCents,
      known: true,
    };
  }
  if (payment.state !== "unknown") return null;
  return { amountCents: localRemaining, known: false };
}

function within(day: string, today: string, endDay: string) {
  return day <= endDay && daysBetween(day, today) <= MAX_OVERDUE_DAYS;
}

export function projectCardCommitments(cards: readonly ProjectionCard[], today: string, endDay: string) {
  const commitments: CashCommitment[] = [];
  const representedInvoices = new Map<string, Set<string>>();
  const now = new Date(`${today}T15:00:00.000Z`);
  let limitedCoverage = false;

  for (const card of cards) {
    const evidence = eligibleEvidence(card.evidence, today);
    limitedCoverage ||= Boolean(card.evidence && !evidence);
    const expenses = card.expenses.filter(
      ({ day, amountCents }) => day <= today && Number.isSafeInteger(amountCents) && amountCents !== 0,
    );
    const months = new Set<string>();
    representedInvoices.set(card.id, months);
    const representedIds = new Set<string>();
    const ambiguousMonths = new Set<string>();
    const closedCandidates = (evidence?.bills ?? []).filter(
      ({ closingDate, dueDate }) => closingDate && closingDate <= today && closingDate <= dueDate,
    );
    const billCounts = new Map<string, number>();
    for (const { dueDate } of evidence?.bills ?? []) {
      const key = month(dueDate);
      billCounts.set(key, (billCounts.get(key) ?? 0) + 1);
    }
    const closed = closedCandidates.filter(({ dueDate }) => {
      if (billCounts.get(month(dueDate)) === 1) return true;
      limitedCoverage ||= within(dueDate, today, endDay);
      return false;
    });
    const billOptions = evidence ? reportedInvoiceOptions(evidence) : [];

    if (evidence) {
      for (const bill of closed) {
        if (!within(bill.dueDate, today, endDay)) continue;
        const balance = paymentBalance(bill, evidence, expenses, billOptions, today);
        const nextMonth = month(addInterval(bill.dueDate, "MONTH", 1, 1));
        const possibleRollover = balance?.amountCents !== 0 && closed.some((next) => month(next.dueDate) === nextMonth);
        if (possibleRollover) {
          representedIds.add(bill.id);
          ambiguousMonths.add(month(bill.dueDate));
          limitedCoverage = true;
          continue;
        }
        const localPaidAfterCache = expenses.some(
          ({ paid, paidAt, day }) =>
            paid &&
            paidAt &&
            Date.parse(paidAt) > Date.parse(evidence.collectedAt) &&
            month(cardDueDay(day, card.closingDay, card.dueDay)) === month(bill.dueDate),
        );
        const hasLocalFallback = expenses.some(
          ({ paid, day }) => !paid && month(cardDueDay(day, card.closingDay, card.dueDay)) === month(bill.dueDate),
        );
        if (
          !balance ||
          (localPaidAfterCache && balance.amountCents > 0) ||
          (!balance.known && (bill.dueDate < today || hasLocalFallback))
        ) {
          limitedCoverage = true;
          continue;
        }
        months.add(month(bill.dueDate));
        representedIds.add(bill.id);
        if (!balance.amountCents) continue;
        commitments.push({
          id: `${card.id}:reported:${bill.id}`,
          label: card.name,
          day: bill.dueDate,
          amountCents: balance.amountCents,
          confidence: balance.known ? "confirmed" : "estimated",
          kind: "invoice",
          cardId: card.id,
        });
      }
    }

    const representedAliases = new Set(
      (evidence?.rows ?? []).filter(({ billId }) => representedIds.has(billId)).flatMap(aliases),
    );
    const localAliases = new Set(expenses.flatMap(aliases));
    for (const line of evidence?.unbilledInstallments ?? []) {
      const due = cardDueDay(line.date, card.closingDay, card.dueDay);
      if (within(due, today, endDay) && !months.has(month(due)) && !aliases(line).some((id) => localAliases.has(id))) {
        limitedCoverage = true;
      }
    }
    const localTotals = new Map<string, number>();
    const localInstallmentHints = new Set<string>();
    for (const expense of expenses) {
      if (expense.paid || aliases(expense).some((id) => representedAliases.has(id))) continue;
      const due = cardDueDay(expense.day, card.closingDay, card.dueDay);
      if (months.has(month(due)) || ambiguousMonths.has(month(due))) continue;
      localTotals.set(due, (localTotals.get(due) ?? 0) + expense.amountCents);
      const description = expense.description.replace(/\s+(?:parc(?:ela)?\.?\s*)?\d+\s*\/\s*\d+$/iu, "");
      localInstallmentHints.add(
        JSON.stringify([month(due), normalizeCardDescription(description), expense.amountCents]),
      );
    }
    for (const [due, amountCents] of localTotals) {
      if (amountCents <= 0) continue;
      if (!Number.isSafeInteger(amountCents) || !within(due, today, endDay)) {
        limitedCoverage ||= due <= endDay;
      } else {
        commitments.push({
          id: `${card.id}:local:${due}`,
          label: card.name,
          day: due,
          amountCents,
          confidence: "estimated",
          kind: "invoice",
          cardId: card.id,
        });
      }
    }

    for (const group of buildPluggyInstallments(evidence, now).groups) {
      if (group.confidence !== "purchaseDate" && group.confidence !== "billingPattern") continue;
      for (const { number, amountCents, dueMonth } of group.projected) {
        const day = addInterval(`${dueMonth}-01`, "MONTH", 0, card.dueDay);
        const hint = JSON.stringify([dueMonth, normalizeCardDescription(group.description), amountCents]);
        if (
          months.has(dueMonth) ||
          ambiguousMonths.has(dueMonth) ||
          localInstallmentHints.has(hint) ||
          day < today ||
          day > endDay
        )
          continue;
        commitments.push({
          id: `${card.id}:${group.id}:${number}`,
          label: group.description,
          day,
          amountCents,
          confidence: "estimated",
          kind: "installment",
          cardId: card.id,
        });
      }
    }
  }
  return {
    commitments: commitments.sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id)),
    representedInvoices,
    limitedCoverage,
  };
}
