import type { TagRef } from "@/lib/tag-math";
import type { CsvIssue, CsvRow } from "./statement-csv";

export const MAX_STATEMENT_BYTES = 512 * 1024;
export const MAX_STATEMENT_ROWS = 1500;

export type ImportReason =
  | { code: "sameDateAndAmount" }
  | { code: "sameAmountDaysApart"; days: number }
  | { code: "similarDescription" }
  | { code: "linkedElsewhere" }
  | { code: "consecutive"; count: number }
  | { code: "oppositeSameDate" }
  | { code: "oppositeDaysApart"; days: number }
  | { code: "onlyEntryForDateAmount" }
  | { code: "anotherPossibleMatch" }
  | { code: "conflictingBankIdentity" }
  | { code: "shiftedDayBatch" };

export interface ImportCandidate {
  id: string;
  accountId: string;
  date: string;
  description: string;
  comparisonDescription?: string;
  confidence: number;
  reasons: ImportReason[];
  categoryId: string | null;
  isTransfer: boolean;
}

export interface ImportSplit {
  transactionId: string;
  description: string;
  date: string;
  amountCents: number;
  lines: number[];
}

export type PluggyBankReviewReason =
  "invoicePayment" | "possibleMatch" | "ownTransfer" | "possibleTransfer" | "split" | "initialBatch" | "confirmation";

export interface ImportPreviewRow extends CsvRow {
  existingId: string | null;
  existingDescription: string | null;
  identityReason: "bank-id" | "fingerprint" | null;
  candidates: ImportCandidate[];
  transferCandidates: ImportCandidate[];
  suggestedCategoryId: string | null;
  possibleTransfer: boolean;
  split: ImportSplit | null;
  ownTransfer: boolean;
  pendingTransferAccountId?: string;
  pendingTransferExternalId?: string;
  pluggyReviewReason?: PluggyBankReviewReason;
  ruleSuggestion?: {
    description?: string;
    categoryId?: string;
    merchant?: { id: string; name: string };
    tags?: TagRef[];
  };
}

export interface ImportPreview {
  rows: ImportPreviewRow[];
  issues: CsvIssue[];
  balanceCents: number;
  closingBalanceCents: number | null;
}

export interface ImportDecision {
  line: number;
  action: "import" | "match" | "split";
  transactionId?: string;
  divide?: boolean;
  description?: string;
  categoryId?: string;
  merchantId?: string;
  transferAccountId?: string;
  counterpartTransactionId?: string;
  confirmPendingTransfer?: string;
}

export interface ImportResult {
  imported: number;
  matched: number;
  divided: number;
  alreadyImported: number;
  renamed: number;
  balanceCents: number;
}

export function statementDescription(row: Pick<CsvRow, "description" | "detail">) {
  return [row.description, row.detail].filter(Boolean).join(" · ").slice(0, 80).trim();
}
