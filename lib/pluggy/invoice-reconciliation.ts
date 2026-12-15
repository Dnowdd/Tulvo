import type { PluggyInvoiceBill, PluggyInvoiceEvidence, PluggyInvoiceLine } from "./invoice-evidence";
import { normalizeCardDescription } from "./sync-review";

const DAY_MS = 86_400_000;
const CANDIDATE_DAYS = 3;

export type InvoiceLocalExpense = { id: string; day: string; description: string; amountCents: number };

type InvoiceLocalIdentity = { externalId: string; sourcePluggyId: string | null };

export type InvoiceLocalRow = InvoiceLocalExpense & { identity: InvoiceLocalIdentity | null };

export type InvoiceIdentity = InvoiceLocalIdentity & {
  cardExpenseId: string | null;
  local: InvoiceLocalExpense | null;
  matchReason: string | null;
};

export type PluggyInvoiceOption = {
  id: string;
  dueDay: string;
  closingDay: string | null;
  totalCents: number;
};

export type PluggyInvoiceLineStatus =
  | "linked"
  | "differentAmount"
  | "missingLocal"
  | "possibleMatch"
  | "ambiguous"
  | "unverified"
  | "adjustment"
  | "ignored";

export type PluggyInvoiceComparison = {
  bill: PluggyInvoiceOption;
  providerLineTotalCents: number | null;
  linkedLocalCents: number | null;
  linkedDifferenceCents: number | null;
  lines: {
    id: string;
    day: string;
    description: string;
    amountCents: number | null;
    status: PluggyInvoiceLineStatus;
    adjustmentKind?: PluggyInvoiceLine["adjustmentKind"];
    sourceExternalId?: string;
    cardLast4?: string;
    local: InvoiceLocalExpense | null;
    differenceCents: number | null;
  }[];
  cardOrigins: { cardLast4: string | null; lineCount: number; reportedCents: number | null }[];
  cycle: {
    startAfterDay: string;
    endDay: string;
    localTotalCents: number | null;
    differenceCents: number | null;
    unconfirmedCount: number;
  } | null;
  payment: {
    state: "unknown" | "reported" | "partial" | "settled";
    reportedCents: number | null;
    chargesCents: number | null;
    remainingCents: number | null;
  };
};

type Bounds = { fromDay: string; toDay: string };
type ComparisonCycle = Pick<NonNullable<PluggyInvoiceComparison["cycle"]>, "startAfterDay" | "endDay">;

function addDays(day: string, days: number) {
  return new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);
}

function nextMonth(day: string, step: number) {
  const month = new Date(`${day.slice(0, 7)}-01T00:00:00.000Z`);
  month.setUTCMonth(month.getUTCMonth() + step);
  return month.toISOString().slice(0, 7);
}

function adjacentBill<T extends PluggyInvoiceOption>(bill: T, bills: readonly T[], step: -1 | 1) {
  const month = bill.dueDay.slice(0, 7);
  if (bills.filter(({ dueDay }) => dueDay.startsWith(month)).length !== 1) return null;
  const adjacent = bills.filter(({ dueDay }) => dueDay.startsWith(nextMonth(bill.dueDay, step)));
  return adjacent.length === 1 ? adjacent[0] : null;
}

export function invoiceComparisonCycle(
  bill: PluggyInvoiceOption,
  bills: readonly PluggyInvoiceOption[],
): ComparisonCycle | null {
  const previous = adjacentBill(bill, bills, -1);
  if (
    !previous?.closingDay ||
    !bill.closingDay ||
    previous.closingDay >= bill.closingDay ||
    previous.closingDay > previous.dueDay ||
    bill.closingDay > bill.dueDay
  )
    return null;
  return { startAfterDay: previous.closingDay, endDay: bill.closingDay };
}

export function invoiceCandidateRanges(lines: readonly PluggyInvoiceLine[], cycle: ComparisonCycle | null): Bounds[] {
  const bounds = lines.flatMap(({ kind, amountCents, date }) =>
    kind === "purchase" && amountCents !== null
      ? [{ fromDay: addDays(date, -CANDIDATE_DAYS), toDay: addDays(date, CANDIDATE_DAYS) }]
      : [],
  );
  if (cycle) bounds.push({ fromDay: addDays(cycle.startAfterDay, 1), toDay: cycle.endDay });
  bounds.sort((a, b) => a.fromDay.localeCompare(b.fromDay));
  const merged: Bounds[] = [];
  for (const range of bounds) {
    const last = merged[merged.length - 1];
    if (!last || range.fromDay > addDays(last.toDay, 1)) merged.push(range);
    else if (range.toDay > last.toDay) last.toDay = range.toDay;
  }
  return merged;
}

function invoiceOption(bill: PluggyInvoiceBill): PluggyInvoiceOption {
  return { id: bill.id, dueDay: bill.dueDate, closingDay: bill.closingDate, totalCents: bill.totalCents };
}

export function reportedInvoiceOptions(evidence: PluggyInvoiceEvidence): PluggyInvoiceOption[] {
  return evidence.bills.map(invoiceOption).sort((a, b) => b.dueDay.localeCompare(a.dueDay) || a.id.localeCompare(b.id));
}

function safeSum(values: Iterable<number>) {
  let total = 0;
  for (const value of values) {
    total += value;
    if (!Number.isSafeInteger(total)) return null;
  }
  return total;
}

function difference(provider: number, local: number) {
  const result = provider - local;
  return Number.isSafeInteger(result) ? result : null;
}

function invoicePayment(
  bill: PluggyInvoiceOption,
  evidence: PluggyInvoiceEvidence | null,
): PluggyInvoiceComparison["payment"] {
  const unknown = { state: "unknown" as const, reportedCents: null, chargesCents: null, remainingCents: null };
  if (!evidence || bill.totalCents <= 0) return unknown;
  const cycles = evidence.bills.map((entry) => ({ ...invoiceOption(entry), entry }));
  const selected = cycles.find(({ id }) => id === bill.id);
  const next = selected && adjacentBill(selected, cycles, 1)?.entry;
  if (!next?.payments?.length) return unknown;

  const payments = new Map<string, NonNullable<PluggyInvoiceBill["payments"]>[number]>();
  for (const payment of next.payments) {
    const previous = payments.get(payment.id);
    if (
      previous &&
      (previous.amountCents !== payment.amountCents || previous.date !== payment.date || previous.type !== payment.type)
    ) {
      return unknown;
    }
    payments.set(payment.id, payment);
  }
  const paymentItems = [...payments.values()];
  const reportedCents = safeSum(paymentItems.map(({ amountCents }) => amountCents));
  if (reportedCents === null || reportedCents <= 0) return unknown;

  const chargesCents = next.charges && !next.charges.ambiguous ? next.charges.chargeableCents : null;
  const target = chargesCents === null ? null : safeSum([bill.totalCents, chargesCents]);
  const reported = { state: "reported" as const, reportedCents, chargesCents, remainingCents: null };
  if (!evidence.complete) return reported;
  const start = bill.closingDay;
  const end = next.closingDate;
  if (start && end && paymentItems.some(({ date }) => date <= start || date > end)) return reported;
  if (target !== null && reportedCents === target) return { ...reported, state: "settled", remainingCents: 0 };
  if (paymentItems.some(({ type }) => type === "FULL_PAYMENT")) return reported;
  if (reportedCents < bill.totalCents || (target !== null && reportedCents < target)) {
    return {
      ...reported,
      state: "partial",
      remainingCents: target === null ? null : difference(target, reportedCents),
    };
  }
  return reported;
}

function identityAliases({ externalId, sourcePluggyId }: InvoiceLocalIdentity) {
  return sourcePluggyId ? new Set([externalId, `pluggy:${sourcePluggyId}`]) : new Set([externalId]);
}

function append<TKey, TValue>(index: Map<TKey, TValue[]>, key: TKey, value: TValue) {
  const list = index.get(key);
  if (list) list.push(value);
  else index.set(key, [value]);
}

function purchaseKey(row: Pick<InvoiceLocalExpense, "amountCents" | "description">) {
  const memo = normalizeCardDescription(row.description);
  return memo.length >= 4 ? `${row.amountCents}:${memo}` : null;
}

function invoiceLines(
  selected: readonly PluggyInvoiceLine[],
  known: readonly PluggyInvoiceLine[],
  identities: readonly InvoiceIdentity[],
  local: readonly InvoiceLocalRow[],
  complete: boolean,
) {
  const byAlias = new Map<string, PluggyInvoiceLine[]>();
  const identityIndex = new Map<string, InvoiceIdentity[]>();
  const localIndex = new Map<string, InvoiceLocalRow[]>();
  for (const line of known) {
    for (const alias of identityAliases(line)) append(byAlias, alias, line);
  }
  for (const identity of identities) {
    for (const alias of identityAliases(identity)) append(identityIndex, alias, identity);
  }
  for (const row of local) {
    const key = purchaseKey(row);
    if (!row.identity && key) append(localIndex, key, row);
  }

  const localUses = new Map<string, number>();
  const draft = selected.map((line) => {
    const aliases = [...identityAliases(line)];
    const conflictingLine = aliases.some((alias) => (byAlias.get(alias)?.length ?? 0) > 1);
    const exact = [...new Set(aliases.flatMap((alias) => identityIndex.get(alias) ?? []))];
    const previous = exact[0];
    const linked = exact.length === 1 ? (previous?.local ?? null) : null;
    const key = line.amountCents !== null ? purchaseKey({ ...line, amountCents: line.amountCents }) : null;
    const possible =
      !conflictingLine && !previous && key && line.kind === "purchase"
        ? (localIndex.get(key) ?? []).filter(
            ({ day }) => Math.abs(Date.parse(day) - Date.parse(line.date)) <= CANDIDATE_DAYS * DAY_MS,
          )
        : [];
    for (const { id } of possible) localUses.set(id, (localUses.get(id) ?? 0) + 1);
    return { line, conflictingLine: conflictingLine || exact.length > 1, previous, linked, possible };
  });

  return draft.map(({ line, conflictingLine, previous, linked, possible }, index) => {
    const candidate = possible.length === 1 && localUses.get(possible[0].id) === 1 ? possible[0] : null;
    const delta =
      linked && line.amountCents !== null && !conflictingLine ? difference(line.amountCents, linked.amountCents) : null;
    let status: PluggyInvoiceLineStatus;
    if (conflictingLine) status = "ambiguous";
    else if (line.kind === "adjustment" && !line.adjustmentKind) status = "adjustment";
    else if (linked && delta !== null) status = delta === 0 ? "linked" : "differentAmount";
    else if (line.kind === "adjustment") status = "adjustment";
    else if (previous && !previous.cardExpenseId && !previous.matchReason) status = "ignored";
    else if (line.amountCents === null) status = "unverified";
    else if (candidate) status = "possibleMatch";
    else if (possible.length) status = "ambiguous";
    else status = complete ? "missingLocal" : "unverified";
    const counterpart = !conflictingLine ? (linked ?? candidate) : null;
    return {
      id: `invoice-line-${index + 1}`,
      day: line.date,
      description: line.description,
      amountCents: line.amountCents,
      status,
      ...(line.adjustmentKind ? { adjustmentKind: line.adjustmentKind } : {}),
      ...(line.adjustmentKind && line.sourceVersion ? { sourceExternalId: line.externalId } : {}),
      ...(line.cardLast4 && /^\d{4}$/.test(line.cardLast4) ? { cardLast4: line.cardLast4 } : {}),
      local: counterpart && {
        id: counterpart.id,
        day: counterpart.day,
        description: counterpart.description,
        amountCents: counterpart.amountCents,
      },
      differenceCents: status === "linked" || status === "differentAmount" ? delta : null,
    };
  });
}

function cardOrigins(lines: PluggyInvoiceComparison["lines"]): PluggyInvoiceComparison["cardOrigins"] {
  const groups = new Map<string | null, PluggyInvoiceComparison["lines"]>();

  for (const line of lines) append(groups, line.cardLast4 ?? null, line);
  if (groups.size === 0 || (groups.size === 1 && groups.has(null))) return [];

  return [...groups.entries()]
    .sort(([left], [right]) => (left === null ? 1 : right === null ? -1 : left.localeCompare(right)))
    .map(([cardLast4, group]) => ({
      cardLast4,
      lineCount: group.length,
      reportedCents: group.every(({ amountCents, status }) => amountCents !== null && status !== "ambiguous")
        ? safeSum(group.map(({ amountCents }) => amountCents!))
        : null,
    }));
}

export function reconcilePluggyInvoice({
  bill,
  bills,
  evidence,
  identities,
  local,
  localComplete = true,
}: {
  bill: PluggyInvoiceOption;
  bills: readonly PluggyInvoiceOption[];
  evidence: PluggyInvoiceEvidence | null;
  identities: readonly InvoiceIdentity[];
  local: readonly InvoiceLocalRow[];
  localComplete?: boolean;
}): PluggyInvoiceComparison {
  const all = evidence?.rows ?? [];
  const selected = all.filter(({ billId }) => billId === bill.id);
  const complete = evidence?.complete ?? false;
  const lines = invoiceLines(selected, all, identities, localComplete ? local : [], complete && localComplete);
  const linked = lines.filter(({ status, local }) => (status === "linked" || status === "differentAmount") && local);
  const providerLineTotalCents =
    complete && lines.every(({ amountCents, status }) => amountCents !== null && status !== "ambiguous")
      ? safeSum(lines.map(({ amountCents }) => amountCents!))
      : null;
  const linkedLocalCents = linked.length ? safeSum(linked.map(({ local }) => local!.amountCents)) : null;
  const linkedDifferenceCents = linkedLocalCents === null ? null : difference(bill.totalCents, linkedLocalCents);
  const bounds = invoiceComparisonCycle(bill, bills);
  const cycle = localComplete && bounds ? estimatedInvoiceCycle(bill, bounds, all, lines, local) : null;
  return {
    bill,
    providerLineTotalCents,
    linkedLocalCents,
    linkedDifferenceCents,
    lines,
    cardOrigins: cardOrigins(lines),
    cycle,
    payment: invoicePayment(bill, evidence),
  };
}

function estimatedInvoiceCycle(
  bill: PluggyInvoiceOption,
  bounds: ComparisonCycle,
  rows: readonly PluggyInvoiceLine[],
  lines: PluggyInvoiceComparison["lines"],
  local: readonly InvoiceLocalRow[],
): NonNullable<PluggyInvoiceComparison["cycle"]> {
  const confirmed = new Map(
    lines
      .filter(({ status, local }) => local && (status === "linked" || status === "differentAmount"))
      .map(({ local }) => [local!.id, local!.amountCents]),
  );
  const elsewhere = new Set(
    rows.filter(({ billId }) => billId !== bill.id).flatMap((line) => [...identityAliases(line)]),
  );
  const unconfirmed = local.filter(
    (row) =>
      !confirmed.has(row.id) &&
      row.day > bounds.startAfterDay &&
      row.day <= bounds.endDay &&
      (!row.identity || [...identityAliases(row.identity)].every((alias) => !elsewhere.has(alias))),
  );
  const localTotalCents = safeSum([...confirmed.values(), ...unconfirmed.map(({ amountCents }) => amountCents)]);
  return {
    ...bounds,
    localTotalCents,
    differenceCents: localTotalCents === null ? null : difference(bill.totalCents, localTotalCents),
    unconfirmedCount: unconfirmed.length,
  };
}
