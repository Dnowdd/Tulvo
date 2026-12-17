import type { CsvRow } from "@/lib/statement-csv";
import type { PluggyTransaction } from "@/lib/pluggy/statement";
import { pluggyAmountInBrl, pluggyDay } from "@/lib/pluggy/statement";

export type BankReviewRow = Pick<CsvRow, "date" | "description" | "detail" | "amountCents"> & {
  externalId: string;
  invoicePayment?: true;
  manualReview?: true;
};

export type CardReviewIssue = "change" | "refund" | "conflict" | "missing";

export type CardReviewRow = Omit<BankReviewRow, "detail" | "invoicePayment" | "manualReview"> & {
  issue?: CardReviewIssue;
  sourceVersion?: string;
  sourcePluggyId?: string;
};

export type FetchedCardRow = CardReviewRow & {
  pluggyId: string;
  autoEligible: boolean;
  posted: boolean;
  installment: boolean;
};

type ReviewRow = BankReviewRow | CardReviewRow;
type ReviewKind = "bank" | "card";

export type PluggySyncSummary = {
  added: number;
  review: number;
  alreadyPresent?: number;
};

export type PluggyCardDecision = {
  externalId: string;
  version: string;
  action: "import" | "importUnmatched" | "match" | "skip";
  expenseId?: string;
};

export type PluggyCardReviewEntry = {
  externalId: string;
  version: string;
  date: string;
  description: string;
  amount: number;
  issue?: CardReviewIssue;
  candidates: { id: string; date: string; description: string }[];
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function hasInitialBankReview(value: unknown) {
  return record(value) && value.kind === "bank" && value.initial === true;
}

function validReviewDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function cardInitialReviewedThrough(value: unknown) {
  return record(value) && value.kind === "card" && validReviewDay(value.initialReviewed) ? value.initialReviewed : null;
}

export function cardPendingReview(rows: CardReviewRow[], initialReviewed: string | null) {
  return { kind: "card", rows, ...(initialReviewed ? { initialReviewed } : {}) };
}

function isReviewRow(value: unknown): value is CardReviewRow {
  return (
    record(value) &&
    typeof value.externalId === "string" &&
    value.externalId.length > 0 &&
    typeof value.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.date) &&
    typeof value.description === "string" &&
    (value.issue === undefined ||
      value.issue === "change" ||
      value.issue === "refund" ||
      value.issue === "conflict" ||
      value.issue === "missing") &&
    (value.sourceVersion === undefined ||
      (typeof value.sourceVersion === "string" && value.sourceVersion.length === 43)) &&
    (value.sourcePluggyId === undefined ||
      (typeof value.sourcePluggyId === "string" &&
        value.sourcePluggyId.length > 0 &&
        value.sourcePluggyId.length <= 248)) &&
    Number.isSafeInteger(value.amountCents) &&
    value.amountCents !== 0
  );
}

export function readReview(value: unknown, kind: "bank"): BankReviewRow[];
export function readReview(value: unknown, kind: "card"): CardReviewRow[];
export function readReview(value: unknown, kind: ReviewKind): ReviewRow[] {
  if (!record(value) || value.kind !== kind || !Array.isArray(value.rows)) return [];
  return value.rows.filter(
    (row): row is ReviewRow =>
      isReviewRow(row) &&
      (kind === "card" || ("detail" in row && (row.detail === null || typeof row.detail === "string"))),
  );
}

export function mergeReview<T extends ReviewRow>(previous: T[], next: T[], known: ReadonlySet<string>) {
  const pending = new Map<string, T>();
  for (const row of [...previous, ...next]) {
    if (!known.has(row.externalId)) pending.set(row.externalId, row);
  }
  return [...pending.values()].sort((left, right) => left.date.localeCompare(right.date));
}

function csvCell(value: string | null) {
  const text = value ?? "";
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function bankReviewCsv(rows: BankReviewRow[]) {
  return [
    "Date;Description;Detail;Amount;Transaction ID",
    ...rows.map((row) =>
      [row.date, row.description, row.detail, (row.amountCents / 100).toFixed(2), row.externalId]
        .map(csvCell)
        .join(";"),
    ),
    "",
  ].join("\r\n");
}

export function bankReviewMatches(row: CsvRow, pending: BankReviewRow | undefined) {
  return Boolean(
    pending &&
    row.externalId === pending.externalId &&
    row.date === pending.date &&
    row.amountCents === pending.amountCents &&
    row.description === pending.description &&
    row.detail === pending.detail,
  );
}

export function possibleInvoicePayment(description: string, operationType?: string | null) {
  const text = description
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase();
  return (
    operationType === "PAGAMENTO_FATURA" || (/\bfatura\b/.test(text) && /\b(pag\w*|pgto|pgt|quitacao)\b/.test(text))
  );
}

export function normalizeCardDescription(description: string) {
  return description
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim();
}

function simpleCardPurchase(transaction: PluggyTransaction, description: string) {
  const data = transaction.creditCardMetadata;
  const operation = transaction.operationType;
  const payment = data?.paymentType;
  return (
    transaction.status === "POSTED" &&
    (operation == null || operation === "PAGAMENTO" || operation === "COMPRA") &&
    !data?.feeType &&
    !data?.otherCreditsType &&
    (data?.installmentNumber == null || data.installmentNumber === 1) &&
    (data?.totalInstallments == null || data.totalInstallments === 1) &&
    (payment === "SINGLE" || payment === "A_VISTA" || (payment == null && data?.totalInstallments === 1)) &&
    !/\b(?:parc\w*|parcel\w*|tarifa|anuidade|saque|encargo\w*|juros|cashback|ajuste\w*|estorno|reembolso|credito|devolucao|refund)\b/.test(
      normalizeCardDescription(description),
    )
  );
}

function cardInstallment(transaction: PluggyTransaction, description: string) {
  const data = transaction.creditCardMetadata;
  return (
    data?.paymentType === "INSTALLMENT" ||
    data?.paymentType === "A_PRAZO" ||
    (data?.installmentNumber ?? 0) > 1 ||
    (data?.totalInstallments ?? 0) > 1 ||
    /\b\d{1,3}\s*(?:\/|\bde\b)\s*\d{1,3}\b/i.test(description)
  );
}

export function cardReviewRows(transactions: PluggyTransaction[], firstDay: string, lastDay: string) {
  const rows: FetchedCardRow[] = [];
  for (const transaction of transactions) {
    const date = pluggyDay(transaction.date);
    const description = transaction.description.trim().slice(0, 80);
    const refund =
      transaction.operationType === "ESTORNO" ||
      (transaction.type === "CREDIT" &&
        /\b(?:estorno|reembolso|devolucao|refund)\b/.test(normalizeCardDescription(description)));
    const amountBrl = pluggyAmountInBrl(transaction);
    const amountCents = amountBrl === null ? 0 : Math.round(Math.abs(amountBrl) * 100);
    if (
      (transaction.type !== "DEBIT" && !refund) ||
      possibleInvoicePayment(description, transaction.operationType) ||
      !validReviewDay(date) ||
      date < firstDay ||
      date > lastDay ||
      !description ||
      !Number.isSafeInteger(amountCents) ||
      amountCents <= 0 ||
      amountCents > 99_999_999_900
    ) {
      continue;
    }
    const providerId = transaction.providerId?.trim();
    const pluggyId = transaction.id.trim();
    const externalId = providerId ? `provider:${providerId}` : `pluggy:${pluggyId}`;
    if (!pluggyId || pluggyId.length > 248 || externalId.length > 255) continue;
    const installment = cardInstallment(transaction, description);
    rows.push({
      externalId,
      pluggyId,
      date,
      description,
      amountCents,
      posted: transaction.status == null || transaction.status === "POSTED",
      installment,
      autoEligible:
        !refund &&
        !installment &&
        normalizeCardDescription(description).length >= 4 &&
        simpleCardPurchase(transaction, description),
      ...(refund ? { issue: "refund" } : {}),
    });
  }
  return rows;
}
