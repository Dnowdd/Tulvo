import { normalizeText } from "@/lib/merchants/match";
import { pluggyReportedCardLast4, readPluggyCardLast4 } from "./card-origin";
import { cardSourceVersion } from "./card-source-version";
import { pluggyDay, pluggyToday } from "./statement";
import { cardReviewRows, possibleInvoicePayment } from "./sync-review";

export const MAX_INVOICE_BILLS = 24;
export const MAX_INVOICE_ROWS = 2_000;
const MAX_UNBILLED_INSTALLMENTS = 500;
const MAX_PENDING_PURCHASES = 300;
const MAX_POSTED_PURCHASES = 1_000;
const AUTHORIZATION_LOOKBACK_MS = 60 * 86_400_000;
const MAX_COMPONENTS = 100;
const MAX_CENTS = 99_999_999_999_999;
const CACHE_VERSION = 1;
const BILL_LOOKBACK_MS = 45 * 86_400_000;

export type PluggyInvoiceScope = { itemId: string; providerAccountId: string };
type PaymentType = "FULL_PAYMENT" | "MINIMUM_PAYMENT" | "OTHER";

export type PluggyInvoiceBill = {
  id: string;
  dueDate: string;
  closingDate: string | null;
  totalCents: number;
  minimumPaymentCents: number | null;
  payments: { id: string; date: string; amountCents: number; type: PaymentType }[] | null;
  charges: { chargeableCents: number; ambiguous: boolean } | null;
};

export type PluggyInstallmentMetadata = { number: number; total: number; purchaseDay: string | null };

export type PluggyInvoiceLine = {
  billId: string;
  externalId: string;
  sourcePluggyId: string;
  date: string;
  billPostDate: string | null;
  description: string;
  amountCents: number | null;
  cardLast4?: string;
  kind: "purchase" | "adjustment";
  adjustmentKind?: "refund" | "fee";
  sourceVersion?: string;
  installment?: PluggyInstallmentMetadata;
};

export type PluggyUnbilledInstallment = Omit<PluggyInvoiceLine, "billId" | "installment"> & {
  billId: null;
  installment: PluggyInstallmentMetadata;
};

export type PluggyCardAuthorization = {
  sourcePluggyId: string;
  externalId: string;
  date: string;
  description: string;
  amountCents: number;
  cardLast4?: string;
};

export type PluggyAuthorizationEvidence = {
  rows: PluggyCardAuthorization[];
  posted: PluggyCardAuthorization[];
  complete: boolean;
};

export type PluggyInvoiceEvidence = {
  collectedAt: string;
  complete: boolean;
  bills: PluggyInvoiceBill[];
  rows: PluggyInvoiceLine[];
  unbilledInstallments?: PluggyUnbilledInstallment[];
  pending?: PluggyAuthorizationEvidence;
};

export function invoiceRecord(value: unknown) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function identifier(value: unknown, max = 100) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max && !/[\p{Cc}\p{Cf}]/u.test(value)
    ? value.trim()
    : null;
}

function day(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)) return null;
  const iso = value.slice(0, 10);
  const parsed = new Date(iso);
  return parsed.toJSON()?.slice(0, 10) === iso ? iso : null;
}

function timestamp(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  return new Date(value).toJSON();
}

function storedCents(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && Math.abs(value) <= MAX_CENTS ? value : null;
}

function toCents(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? storedCents(Math.round(value * 100)) : null;
}

function paymentType(value: unknown): PaymentType {
  return value === "FULL_PAYMENT" || value === "MINIMUM_PAYMENT" ? value : "OTHER";
}

function payments(value: unknown, cached = false): PluggyInvoiceBill["payments"] {
  if (!Array.isArray(value) || value.length > MAX_COMPONENTS) return null;
  const unique = new Map<string, NonNullable<PluggyInvoiceBill["payments"]>[number]>();
  for (const raw of value) {
    const row = invoiceRecord(raw);
    const id = identifier(row?.id);
    const date = day(cached ? row?.date : row?.paymentDate);
    const amountCents = cached ? storedCents(row?.amountCents) : toCents(row?.amount);
    if (!row || !id || !date || amountCents === null || amountCents < 0 || (!cached && row.currencyCode !== "BRL"))
      return null;
    if (amountCents === 0) continue;
    const type = paymentType(cached ? row.type : row.valueType);
    const existing = unique.get(id);
    if (existing && (existing.date !== date || existing.amountCents !== amountCents || existing.type !== type))
      return null;
    unique.set(id, { id, date, amountCents, type });
  }
  return [...unique.values()].sort(
    (left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id),
  );
}

const chargeable = new Set(["IOF", "LATE_PAYMENT_FEE", "LATE_PAYMENT_INTEREST", "LATE_PAYMENT_REMUNERATIVE_INTEREST"]);
const informational = new Set(["saldo em atraso", "juros de divida encerrada"]);

function charges(value: unknown): PluggyInvoiceBill["charges"] {
  if (!Array.isArray(value) || value.length > MAX_COMPONENTS) return null;
  const unique = new Map<string, { type: string; amountCents: number; note: string }>();
  let ambiguous = false;
  for (const raw of value) {
    const row = invoiceRecord(raw);
    const id = identifier(row?.id);
    const type = identifier(row?.type);
    const amountCents = toCents(row?.amount);
    if (!id || !type || amountCents === null || amountCents < 0 || row?.currencyCode !== "BRL") {
      ambiguous = true;
      continue;
    }
    if (amountCents === 0) continue;
    const note = typeof row.additionalInfo === "string" ? normalizeText(row.additionalInfo.slice(0, 200)) : "";
    const existing = unique.get(id);
    if (existing && (existing.type !== type || existing.amountCents !== amountCents || existing.note !== note))
      return null;
    unique.set(id, { type, amountCents, note });
  }
  let chargeableCents = 0;
  for (const { type, amountCents, note } of unique.values()) {
    if (chargeable.has(type)) chargeableCents += amountCents;
    else if (type !== "OTHER" || !informational.has(note)) ambiguous = true;
  }
  return storedCents(chargeableCents) === null ? null : { chargeableCents, ambiguous };
}

function readCharges(value: unknown): PluggyInvoiceBill["charges"] {
  const row = invoiceRecord(value);
  const chargeableCents = storedCents(row?.chargeableCents);
  return chargeableCents !== null && chargeableCents >= 0 && typeof row?.ambiguous === "boolean"
    ? { chargeableCents, ambiguous: row.ambiguous }
    : null;
}

function invoiceBill(value: unknown, cached = false): PluggyInvoiceBill | null {
  const row = invoiceRecord(value);
  const id = identifier(row?.id);
  const dueDate = day(row?.dueDate);
  const totalCents = cached ? storedCents(row?.totalCents) : toCents(row?.totalAmount);
  if (!row || !id || !dueDate || totalCents === null || (!cached && row.totalAmountCurrencyCode !== "BRL")) return null;
  const minimumPaymentCents = cached ? storedCents(row.minimumPaymentCents) : toCents(row.minimumPaymentAmount);
  return {
    id,
    dueDate,
    closingDate: day(cached ? row.closingDate : row.billClosingDate),
    totalCents,
    minimumPaymentCents: minimumPaymentCents !== null && minimumPaymentCents >= 0 ? minimumPaymentCents : null,
    payments: payments(row.payments, cached),
    charges: cached ? readCharges(row.charges) : charges(row.financeCharges),
  };
}

export function normalizePluggyInvoiceBills(values: unknown[], providerAccountId: string) {
  const bills = new Map<string, PluggyInvoiceBill>();
  const conflicts = new Set<string>();
  let complete = true;
  for (const value of values) {
    const row = invoiceRecord(value);
    if (row?.accountId != null && row.accountId !== providerAccountId) {
      complete = false;
      continue;
    }
    const bill = invoiceBill(value);
    if (!bill) {
      complete = false;
      continue;
    }
    const existing = bills.get(bill.id);
    if (existing && JSON.stringify(existing) !== JSON.stringify(bill)) conflicts.add(bill.id);
    bills.set(bill.id, bill);
  }
  const ordered = [...bills.values()]
    .filter(({ id }) => !conflicts.has(id))
    .sort((left, right) => right.dueDate.localeCompare(left.dueDate) || left.id.localeCompare(right.id));
  return {
    bills: ordered.slice(0, MAX_INVOICE_BILLS),
    complete: complete && !conflicts.size && ordered.length <= MAX_INVOICE_BILLS,
  };
}

function chargeKind(type: unknown, operation: unknown, feeType: unknown): PluggyInvoiceLine["kind"] {
  return type === "CREDIT" ||
    operation === "TARIFA" ||
    operation === "ESTORNO" ||
    operation === "CASHBACK" ||
    operation === "OPERACOES_CREDITO_CONTRATADAS_CARTAO" ||
    Boolean(feeType)
    ? "adjustment"
    : "purchase";
}

function providerAdjustmentKind(
  type: unknown,
  operation: unknown,
  feeType: unknown,
  description: string,
): PluggyInvoiceLine["adjustmentKind"] {
  if (operation === "CASHBACK" || operation === "OPERACOES_CREDITO_CONTRATADAS_CARTAO") return undefined;
  if (
    type === "CREDIT" &&
    (operation === "ESTORNO" || /\b(?:estorno|reembolso|devolucao|refund)\b/.test(normalizeText(description)))
  )
    return "refund";
  const fee = typeof feeType === "string" ? normalizeText(feeType) : "";
  if (
    type === "DEBIT" &&
    (operation === "TARIFA" || (fee && !["na", "n a", "none", "not applicable", "sem tarifa"].includes(fee)))
  )
    return "fee";
  return undefined;
}

function installmentMetadata(metadata: Record<string, unknown> | null, cached: boolean) {
  const number = cached ? metadata?.number : metadata?.installmentNumber;
  const total = cached ? metadata?.total : metadata?.totalInstallments;
  if (
    typeof number !== "number" ||
    typeof total !== "number" ||
    !Number.isSafeInteger(number) ||
    !Number.isSafeInteger(total) ||
    number < 1 ||
    number > total ||
    total < 2 ||
    total > 360
  ) {
    return undefined;
  }
  return { number, total, purchaseDay: day(cached ? metadata?.purchaseDay : metadata?.purchaseDate) };
}

function invoiceLine<BillId extends string | null>(value: unknown, billId: BillId, cached = false) {
  const row = invoiceRecord(value);
  const metadata = invoiceRecord(row?.creditCardMetadata);
  const cardLast4 = cached ? readPluggyCardLast4(row?.cardLast4) : pluggyReportedCardLast4(metadata?.cardNumber);
  const sourcePluggyId = identifier(cached ? row?.sourcePluggyId : row?.id, 248);
  const providerId = identifier(row?.providerId, 246);
  const date = typeof row?.date === "string" ? (cached ? day(row.date) : pluggyDay(row.date)) : null;
  const description =
    typeof row?.description === "string"
      ? row.description
          .replace(/[\p{Cc}\p{Cf}]/gu, " ")
          .trim()
          .slice(0, 100)
      : "";
  const externalId = cached
    ? identifier(row?.externalId, 255)
    : providerId
      ? `provider:${providerId}`
      : sourcePluggyId
        ? `pluggy:${sourcePluggyId}`
        : null;
  if (!row || !sourcePluggyId || !date || !description || !externalId) return null;
  const converted = toCents(row.amountInAccountCurrency);
  const amount = converted ?? (row.currencyCode === "BRL" ? toCents(row.amount) : null);
  const amountCents = cached
    ? storedCents(row.amountCents)
    : amount === null
      ? null
      : Math.abs(amount) * (row.type === "CREDIT" ? -1 : 1);
  const kind = cached
    ? row.kind === "adjustment"
      ? "adjustment"
      : "purchase"
    : chargeKind(row.type, row.operationType, metadata?.feeType);
  const adjustmentKind =
    kind !== "adjustment"
      ? undefined
      : cached
        ? row.adjustmentKind === "refund" || row.adjustmentKind === "fee"
          ? row.adjustmentKind
          : undefined
        : providerAdjustmentKind(row.type, row.operationType, metadata?.feeType, description);
  let sourceVersion: string | undefined;
  if (adjustmentKind && amountCents !== null) {
    if (cached) {
      if (typeof row.sourceVersion === "string" && /^[\w-]{43}$/.test(row.sourceVersion))
        sourceVersion = row.sourceVersion;
    } else {
      const [review] = cardReviewRows(
        [
          {
            id: sourcePluggyId,
            providerId,
            date,
            description: typeof row.description === "string" ? row.description : description,
            amount: amountCents / 100,
            currencyCode: "BRL",
            type: row.type === "CREDIT" ? "CREDIT" : "DEBIT",
            operationType: typeof row.operationType === "string" ? row.operationType : null,
            creditCardMetadata: {
              paymentType: typeof metadata?.paymentType === "string" ? metadata.paymentType : null,
              installmentNumber: typeof metadata?.installmentNumber === "number" ? metadata.installmentNumber : null,
              totalInstallments: typeof metadata?.totalInstallments === "number" ? metadata.totalInstallments : null,
            },
          },
        ],
        date,
        date,
      );
      if (review) sourceVersion = cardSourceVersion(review);
    }
  }
  const installment =
    kind === "purchase" ? installmentMetadata(cached ? invoiceRecord(row.installment) : metadata, cached) : undefined;
  return {
    billId,
    externalId,
    sourcePluggyId,
    date,
    billPostDate: day(cached ? row.billPostDate : metadata?.billPostDate),
    description,
    amountCents,
    ...(cardLast4 ? { cardLast4 } : {}),
    kind,
    ...(adjustmentKind ? { adjustmentKind } : {}),
    ...(sourceVersion ? { sourceVersion } : {}),
    ...(installment ? { installment } : {}),
  };
}

function unbilledInstallment(value: unknown, cached = false): PluggyUnbilledInstallment | null {
  const line = invoiceLine(value, null, cached);
  return line?.installment ? { ...line, installment: line.installment } : null;
}

function cardAuthorization(value: unknown, cached = false): PluggyCardAuthorization | null {
  const line = invoiceLine(value, null, cached);
  if (line?.kind !== "purchase" || line.amountCents === null || line.amountCents <= 0) return null;
  const { sourcePluggyId, externalId, date, description, amountCents, cardLast4 } = line;
  return { sourcePluggyId, externalId, date, description, amountCents, ...(cardLast4 ? { cardLast4 } : {}) };
}

function acceptInvoiceDuplicate<T extends { cardLast4?: string }>(previous: T | undefined, current: T) {
  if (!previous) return current;
  const { cardLast4: previousCard, ...previousFields } = previous;
  const { cardLast4: currentCard, ...currentFields } = current;
  if (JSON.stringify(previousFields) !== JSON.stringify(currentFields)) return null;
  if (previousCard === currentCard) return current;
  const merged = { ...current };
  delete merged.cardLast4;
  return merged;
}

export function readPluggyCardAuthorization(value: unknown): PluggyCardAuthorization | null {
  return cardAuthorization(value, true);
}

function collectAuthorizations(authorizations: PluggyCardAuthorization[], limit: number) {
  const entries = new Map<string, PluggyCardAuthorization>();
  const conflicts = new Set<string>();
  for (const authorization of authorizations) {
    const { externalId } = authorization;
    const duplicate = acceptInvoiceDuplicate(entries.get(externalId), authorization);
    if (duplicate) entries.set(externalId, duplicate);
    else conflicts.add(externalId);
  }
  const sorted = [...entries.values()]
    .filter(({ externalId }) => !conflicts.has(externalId))
    .sort((left, right) => right.date.localeCompare(left.date) || left.externalId.localeCompare(right.externalId));
  return { rows: sorted.slice(0, limit), complete: !conflicts.size && sorted.length <= limit };
}

export function normalizePluggyCardAuthorizations(
  values: unknown[],
  providerAccountId: string,
  now = new Date(),
): PluggyAuthorizationEvidence {
  const today = Date.parse(pluggyToday(now));
  const pending: PluggyCardAuthorization[] = [];
  const posted: PluggyCardAuthorization[] = [];
  let complete = true;
  for (const value of values) {
    const row = invoiceRecord(value);
    if (!row || (row.accountId != null && row.accountId !== providerAccountId)) {
      complete = false;
      continue;
    }
    if (row.type !== "DEBIT" || row.operationType === "PAGAMENTO_FATURA") continue;
    const date = Date.parse(typeof row.date === "string" ? (pluggyDay(row.date) ?? "") : "");
    if (date < today - AUTHORIZATION_LOOKBACK_MS || date > today) continue;
    if (typeof row.description === "string" && possibleInvoicePayment(row.description)) continue;
    if (chargeKind(row.type, row.operationType, invoiceRecord(row.creditCardMetadata)?.feeType) !== "purchase") {
      continue;
    }
    const authorization = cardAuthorization(value);
    if (!authorization || (row.status !== "PENDING" && row.status !== "POSTED")) {
      complete = false;
      continue;
    }
    (row.status === "PENDING" ? pending : posted).push(authorization);
  }
  const first = collectAuthorizations(pending, MAX_PENDING_PURCHASES);
  const second = collectAuthorizations(posted, MAX_POSTED_PURCHASES);
  return { rows: first.rows, posted: second.rows, complete: complete && first.complete && second.complete };
}

function readAuthorizationEvidence(value: unknown): PluggyAuthorizationEvidence | undefined {
  const record = invoiceRecord(value);
  if (!Array.isArray(record?.rows) || !Array.isArray(record.posted)) return undefined;
  const rows = record.rows.slice(0, MAX_PENDING_PURCHASES).flatMap((entry) => readPluggyCardAuthorization(entry) ?? []);
  const posted = record.posted
    .slice(0, MAX_POSTED_PURCHASES)
    .flatMap((entry) => readPluggyCardAuthorization(entry) ?? []);
  const first = collectAuthorizations(rows, MAX_PENDING_PURCHASES);
  const second = collectAuthorizations(posted, MAX_POSTED_PURCHASES);
  const complete =
    record.complete === true &&
    rows.length === record.rows.length &&
    posted.length === record.posted.length &&
    first.complete &&
    second.complete;
  return { rows: first.rows, posted: second.rows, complete };
}

export function normalizePluggyInvoiceRows(values: unknown[], providerAccountId: string, bills: PluggyInvoiceBill[]) {
  const dueDays = new Map(bills.map(({ id, dueDate }) => [id, dueDate]));
  const oldestBill = bills.at(-1);
  const earliestRelevantTime = oldestBill
    ? Date.parse(oldestBill.closingDate ?? oldestBill.dueDate) - BILL_LOOKBACK_MS
    : null;
  const rows = new Map<string, PluggyInvoiceLine>();
  const conflict = new Set<string>();
  const billedIds = new Set<string>();
  const billedProviderIds = new Set<string>();
  const unbilled = new Map<string, PluggyUnbilledInstallment>();
  const unbilledConflicts = new Set<string>();
  let complete = true;
  for (const value of values) {
    const row = invoiceRecord(value);
    if (!row || (row.accountId != null && row.accountId !== providerAccountId)) {
      complete = false;
      continue;
    }
    if (row.status === "PENDING" || row.operationType === "PAGAMENTO_FATURA") continue;
    if (row.status !== "POSTED" && row.status != null) {
      complete = false;
      continue;
    }
    const description = typeof row.description === "string" ? row.description : "";
    if (
      possibleInvoicePayment(description) ||
      (row.type === "CREDIT" && normalizeText(description) === "pagamento recebido")
    )
      continue;
    const rawBillId = invoiceRecord(row.creditCardMetadata)?.billId;
    const billId = identifier(rawBillId);
    if (billId) {
      const id = identifier(row.id, 248);
      if (id) billedIds.add(id);
      const providerId = identifier(row.providerId, 246);
      if (providerId) billedProviderIds.add(`provider:${providerId}`);
    }
    if (rawBillId == null && row.status === "POSTED" && row.type === "DEBIT") {
      const installment = unbilledInstallment(value);
      if (installment) {
        const duplicate = acceptInvoiceDuplicate(unbilled.get(installment.sourcePluggyId), installment);
        if (duplicate) unbilled.set(installment.sourcePluggyId, duplicate);
        else unbilledConflicts.add(installment.sourcePluggyId);
      }
    }
    if (!billId || (row.type !== "DEBIT" && row.type !== "CREDIT")) {
      const transactionTime = Date.parse(typeof row.date === "string" ? (pluggyDay(row.date) ?? "") : "");
      if (
        earliestRelevantTime !== null &&
        (!Number.isFinite(transactionTime) || transactionTime >= earliestRelevantTime)
      ) {
        complete = false;
      }
      continue;
    }
    if (!dueDays.has(billId)) continue;
    const line = invoiceLine(value, billId);
    if (!line) {
      complete = false;
      continue;
    }
    const duplicate = acceptInvoiceDuplicate(rows.get(line.sourcePluggyId), line);
    if (duplicate) rows.set(line.sourcePluggyId, duplicate);
    else conflict.add(line.sourcePluggyId);
  }
  const ordered = [...rows.values()]
    .filter(({ sourcePluggyId }) => !conflict.has(sourcePluggyId))
    .sort(
      (left, right) =>
        (dueDays.get(right.billId) ?? "").localeCompare(dueDays.get(left.billId) ?? "") ||
        right.date.localeCompare(left.date) ||
        left.sourcePluggyId.localeCompare(right.sourcePluggyId),
    );
  return {
    rows: ordered.slice(0, MAX_INVOICE_ROWS),
    complete: complete && !conflict.size && ordered.length <= MAX_INVOICE_ROWS,
    unbilledInstallments: [...unbilled.values()]
      .filter(
        ({ sourcePluggyId, externalId }) =>
          !billedIds.has(sourcePluggyId) &&
          !billedProviderIds.has(externalId) &&
          !unbilledConflicts.has(sourcePluggyId),
      )
      .sort(
        (left, right) => right.date.localeCompare(left.date) || left.sourcePluggyId.localeCompare(right.sourcePluggyId),
      )
      .slice(0, MAX_UNBILLED_INSTALLMENTS),
  };
}

export function pluggyInvoiceCache(scope: PluggyInvoiceScope, evidence: PluggyInvoiceEvidence) {
  return { version: CACHE_VERSION, itemId: scope.itemId, providerAccountId: scope.providerAccountId, ...evidence };
}

export function readPluggyInvoiceEvidence(value: unknown, scope: PluggyInvoiceScope): PluggyInvoiceEvidence | null {
  const cache = invoiceRecord(value);
  const collectedAt = timestamp(cache?.collectedAt);
  if (
    !cache ||
    cache.version !== CACHE_VERSION ||
    cache.itemId !== scope.itemId ||
    cache.providerAccountId !== scope.providerAccountId ||
    !collectedAt ||
    !Array.isArray(cache.bills) ||
    !Array.isArray(cache.rows)
  )
    return null;
  const bills = cache.bills.slice(0, MAX_INVOICE_BILLS).flatMap((value) => invoiceBill(value, true) ?? []);
  const billIds = new Set(bills.map(({ id }) => id));
  const rows = cache.rows.slice(0, MAX_INVOICE_ROWS).flatMap((value) => {
    const id = identifier(invoiceRecord(value)?.billId);
    const row = id && billIds.has(id) ? invoiceLine(value, id, true) : null;
    return row ? [row] : [];
  });
  const billedIds = new Set(rows.map(({ sourcePluggyId }) => sourcePluggyId));
  const billedExternalIds = new Set(rows.map(({ externalId }) => externalId));
  const unbilledInstallments = Array.isArray(cache.unbilledInstallments)
    ? cache.unbilledInstallments.slice(0, MAX_UNBILLED_INSTALLMENTS).flatMap((value) => {
        const line = invoiceRecord(value)?.billId === null ? unbilledInstallment(value, true) : null;
        return line && !billedIds.has(line.sourcePluggyId) && !billedExternalIds.has(line.externalId) ? [line] : [];
      })
    : undefined;
  const complete =
    cache.complete === true &&
    bills.length === cache.bills.length &&
    billIds.size === bills.length &&
    rows.length === cache.rows.length;
  const pending = readAuthorizationEvidence(cache.pending);
  return {
    bills,
    rows,
    collectedAt,
    complete,
    ...(unbilledInstallments ? { unbilledInstallments } : {}),
    ...(pending ? { pending } : {}),
  };
}
