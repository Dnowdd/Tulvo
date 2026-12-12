import type { CsvRow } from "@/lib/statement-csv";
import type { PluggyTransaction } from "@/lib/pluggy/statement";
import { pluggyAmountInBrl, pluggyDay } from "@/lib/pluggy/statement";

export type BankReviewRow = Pick<CsvRow, "date" | "description" | "detail" | "amountCents"> & {
  externalId: string;
};

export type CardReviewRow = Omit<BankReviewRow, "detail">;

type ReviewRow = BankReviewRow | CardReviewRow;
type ReviewKind = "bank" | "card";

export type PluggySyncSummary = {
  added: number;
  review: number;
};

export type PluggyCardDecision = {
  externalId: string;
  version: string;
  action: "import" | "match" | "skip";
  expenseId?: string;
};

export type PluggyCardReviewEntry = {
  externalId: string;
  version: string;
  date: string;
  description: string;
  amount: number;
  candidates: { id: string; date: string; description: string }[];
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function hasInitialBankReview(value: unknown) {
  return record(value) && value.kind === "bank" && value.initial === true;
}

function isReviewRow(value: unknown): value is CardReviewRow {
  return (
    record(value) &&
    typeof value.externalId === "string" &&
    value.externalId.length > 0 &&
    typeof value.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.date) &&
    typeof value.description === "string" &&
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

export function refreshCardReview(
  previous: CardReviewRow[],
  current: CardReviewRow[],
  known: ReadonlySet<string>,
  completeWindow: { firstDay: string; lastDay: string } | null,
) {
  const retain = completeWindow
    ? previous.filter(({ date }) => date < completeWindow.firstDay || date > completeWindow.lastDay)
    : previous;
  return mergeReview(retain, current, known);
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

export function cardReviewRows(transactions: PluggyTransaction[], firstDay: string, lastDay: string) {
  const rows: CardReviewRow[] = [];
  for (const transaction of transactions) {
    const date = pluggyDay(transaction.date);
    const description = transaction.description.trim().slice(0, 80);
    const amountBrl = pluggyAmountInBrl(transaction);
    const amountCents = amountBrl === null ? 0 : Math.round(Math.abs(amountBrl) * 100);
    if (
      transaction.type !== "DEBIT" ||
      transaction.status === "PENDING" ||
      possibleInvoicePayment(description, transaction.operationType) ||
      transaction.operationType === "ESTORNO" ||
      !date ||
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
    const externalId = providerId ? `provider:${providerId}` : `pluggy:${transaction.id}`;
    if (externalId.length > 255 || (!providerId && !transaction.id)) continue;
    rows.push({ externalId, date, description, amountCents });
  }
  return rows;
}
