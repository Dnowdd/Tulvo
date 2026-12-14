import { createHash } from "node:crypto";
import { statementDescription, type PluggyBankReviewReason } from "../statement-import-types";
import { matchStatementRows, type MatchResult, type MatchTransaction } from "../statement-match";
import { isPlausibleBankMatch, isPlausibleTransferMatch } from "./bank-reconciliation";
import { findPendingBankTransfers, type PendingBankTransferRow } from "./pending-transfers";
import { hasInitialBankReview, possibleInvoicePayment, readReview, type CardReviewIssue } from "./sync-review";

export type PluggyReviewCenterReason =
  | PluggyBankReviewReason
  | "cardChange"
  | "cardRefund"
  | "cardConflict"
  | "cardMissing"
  | "cardPurchase"
  | "pairedTransfer";

type ReasonCounts = Partial<Record<PluggyReviewCenterReason, number>>;

interface ReviewCenterRow {
  externalId: string;
  date: string;
  description: string;
  amountCents: number;
  reason: PluggyReviewCenterReason;
}

export interface PluggyReviewCenterLink {
  id: string;
  kind: "bank" | "card";
  providerName: string;
  accountId: string;
  name: string;
  initial: boolean;
  count: number;
  reasons: ReasonCounts;
  rows: ReviewCenterRow[];
}

interface TransferAccount {
  accountId: string;
  name: string;
  bank: string;
}

export interface PluggyReviewCenterTransfer {
  sourceLinkId: string;
  sourceExternalId: string;
  counterpartLinkId: string;
  counterpartExternalId: string;
  from: TransferAccount;
  to: TransferAccount;
  date: string;
  amountCents: number;
  description: string;
  version: string;
}

export interface PluggyReviewCenterData {
  enabled: boolean;
  links: PluggyReviewCenterLink[];
  transfers: PluggyReviewCenterTransfer[];
  total: number;
  totalsByReason: ReasonCounts;
}

export interface ReviewCenterLinkRecord {
  id: string;
  name: string;
  pendingReview: unknown;
  bankAccount: { id: string; name: string; bank: string } | null;
  creditCard: { id: string; name: string } | null;
}

export function bankReviewReason(
  match: MatchResult,
  invoicePayment: boolean,
  initialBatch: boolean,
): PluggyBankReviewReason {
  if (invoicePayment) return "invoicePayment";
  if (match.ownTransfer) return "ownTransfer";
  if (match.split) return "split";
  if (match.transferCandidates.some(isPlausibleTransferMatch)) return "possibleTransfer";
  if (match.candidates.some(isPlausibleBankMatch)) return "possibleMatch";
  return initialBatch ? "initialBatch" : "confirmation";
}

export function bankReviewAddress(accountId: string, externalId: string) {
  return JSON.stringify([accountId, externalId]);
}

function isReviewDate(day: string) {
  const date = new Date(day);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

export function pendingBankRows(links: ReviewCenterLinkRecord[]) {
  return links.flatMap((link) => {
    const accountId = link.bankAccount?.id;
    return accountId
      ? readReview(link.pendingReview, "bank")
          .filter(({ date }) => isReviewDate(date))
          .map((row) => ({ ...row, accountId, linkId: link.id }))
      : [];
  });
}

export function bankTransferReviewVersion(source: PendingBankTransferRow, counterpart: PendingBankTransferRow) {
  const snapshot = ({
    accountId,
    linkId,
    externalId,
    date,
    amountCents,
    description,
    detail,
    invoicePayment,
  }: PendingBankTransferRow) => [
    accountId,
    linkId,
    externalId,
    date,
    amountCents,
    description,
    detail,
    Boolean(invoicePayment),
  ];
  return createHash("sha256")
    .update(JSON.stringify([snapshot(source), snapshot(counterpart)]))
    .digest("base64url");
}

function isInvoicePayment(row: PendingBankTransferRow) {
  return (
    Boolean(row.invoicePayment) || possibleInvoicePayment(row.description) || possibleInvoicePayment(row.detail ?? "")
  );
}

function reasonCounts(rows: ReviewCenterRow[]) {
  const counts: ReasonCounts = {};
  for (const { reason } of rows) counts[reason] = (counts[reason] ?? 0) + 1;
  return counts;
}

const cardReason: Record<CardReviewIssue, PluggyReviewCenterReason> = {
  change: "cardChange",
  refund: "cardRefund",
  conflict: "cardConflict",
  missing: "cardMissing",
};

function transactionAmountKey(amountCents: number, accountId: string) {
  return JSON.stringify([amountCents, accountId]);
}

function hasLocalEntry(row: PendingBankTransferRow, locallyRecordedAmounts: Map<string, number[]>) {
  const dates = locallyRecordedAmounts.get(transactionAmountKey(row.amountCents, row.accountId)) ?? [];
  const time = Date.parse(row.date);
  return dates.some((day) => Math.abs(day - time) <= 3 * 86_400_000);
}

export function buildPluggyReviewCenter(
  links: ReviewCenterLinkRecord[],
  ledger: MatchTransaction[],
  ownerName: string,
  linkedBankRows: ReadonlySet<string>,
): PluggyReviewCenterData {
  const banks = new Map(
    links.flatMap((link) => (link.bankAccount ? [[link.bankAccount.id, link.bankAccount] as const] : [])),
  );
  const pending = pendingBankRows(links);
  const rowsByAccount = new Map<string, PendingBankTransferRow[]>();
  for (const row of pending) {
    const list = rowsByAccount.get(row.accountId) ?? [];
    list.push(row);
    rowsByAccount.set(row.accountId, list);
  }
  const locallyRecordedAmounts = new Map<string, number[]>();
  for (const entry of ledger) {
    const key = transactionAmountKey(entry.amountCents, entry.accountId);
    const list = locallyRecordedAmounts.get(key) ?? [];
    list.push(Date.parse(entry.date));
    locallyRecordedAmounts.set(key, list);
  }

  const transfers: PluggyReviewCenterTransfer[] = [];
  const paired = new Set<string>();
  for (const [accountId, rows] of rowsByAccount) {
    if (!rows.some((row) => row.amountCents < 0)) continue;
    const matches = findPendingBankTransfers(accountId, pending, ownerName);
    for (const row of rows) {
      if (row.amountCents > 0) continue;
      const counterpart = matches.get(row.externalId);
      if (!counterpart || isInvoicePayment(row) || isInvoicePayment(counterpart)) continue;
      const from = banks.get(row.accountId);
      const to = banks.get(counterpart.accountId);
      if (!from || !to) continue;
      const sourceAddress = bankReviewAddress(row.accountId, row.externalId);
      const counterpartAddress = bankReviewAddress(counterpart.accountId, counterpart.externalId);
      if (
        linkedBankRows.has(sourceAddress) ||
        linkedBankRows.has(counterpartAddress) ||
        hasLocalEntry(row, locallyRecordedAmounts) ||
        hasLocalEntry(counterpart, locallyRecordedAmounts)
      )
        continue;
      paired.add(sourceAddress);
      paired.add(counterpartAddress);
      transfers.push({
        sourceLinkId: row.linkId,
        sourceExternalId: row.externalId,
        counterpartLinkId: counterpart.linkId,
        counterpartExternalId: counterpart.externalId,
        from: { accountId: from.id, name: from.name, bank: from.bank },
        to: { accountId: to.id, name: to.name, bank: to.bank },
        date: row.date,
        amountCents: Math.abs(row.amountCents),
        description: statementDescription(row),
        version: bankTransferReviewVersion(row, counterpart),
      });
    }
  }

  const summarized: PluggyReviewCenterLink[] = [];
  for (const link of links) {
    const target = link.bankAccount ?? link.creditCard;
    if (!target) continue;
    const initial = Boolean(link.bankAccount && hasInitialBankReview(link.pendingReview));
    let rows: ReviewCenterRow[];
    if (link.bankAccount) {
      const open = (rowsByAccount.get(target.id) ?? []).filter(({ accountId, externalId }) => {
        const address = bankReviewAddress(accountId, externalId);
        return !paired.has(address) && !linkedBankRows.has(address);
      });
      const matches = matchStatementRows(
        open.map((row, index) => ({
          ...row,
          line: index + 1,
          category: null,
          existingId: null,
          canLinkPriorImport: true,
        })),
        ledger,
        [],
        target.id,
        ownerName,
      );
      rows = open.map((row, index) => ({
        externalId: row.externalId,
        date: row.date,
        description: statementDescription(row),
        amountCents: row.amountCents,
        reason: bankReviewReason(matches[index], isInvoicePayment(row), initial),
      }));
    } else {
      rows = readReview(link.pendingReview, "card")
        .filter(({ date }) => isReviewDate(date))
        .map((row) => ({
          externalId: row.externalId,
          date: row.date,
          description: row.description,
          amountCents: row.amountCents,
          reason: row.issue ? cardReason[row.issue] : "cardPurchase",
        }));
    }
    if (rows.length) {
      summarized.push({
        id: link.id,
        kind: link.bankAccount ? "bank" : "card",
        providerName: link.name,
        accountId: target.id,
        name: target.name,
        initial,
        count: rows.length,
        reasons: reasonCounts(rows),
        rows: rows.sort((a, b) => b.date.localeCompare(a.date)),
      });
    }
  }

  const regular = summarized.flatMap((link) => link.rows);
  const totalsByReason = reasonCounts(regular);
  if (transfers.length) totalsByReason.pairedTransfer = transfers.length;
  return {
    enabled: true,
    links: summarized,
    transfers: transfers.sort((a, b) => b.date.localeCompare(a.date)),
    total: regular.length + transfers.length,
    totalsByReason,
  };
}
