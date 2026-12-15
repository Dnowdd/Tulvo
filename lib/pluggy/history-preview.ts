import "server-only";

import { createHash } from "node:crypto";
import { parsePluggyBankRows } from "@/lib/pluggy/sync-bank";
import { statementDescription } from "@/lib/statement-import-types";
import type { PluggyTransaction } from "./statement";
import type { PluggySyncRange } from "./sync-range";
import { cardReviewRows, possibleInvoicePayment } from "./sync-review";

type HistoryDestination = { bankAccountId: string | null; creditCardId: string | null };
type HistoryLink = HistoryDestination & { id: string; userId: string; itemId: string; providerAccountId: string };

const PREVIEW_ROWS = 50;

export function pluggyHistoryRows(
  destination: HistoryDestination,
  transactions: PluggyTransaction[],
  { firstDay, lastDay }: PluggySyncRange,
) {
  if (destination.bankAccountId) {
    return {
      kind: "bank" as const,
      rows: parsePluggyBankRows(transactions, firstDay, lastDay),
      invoicePaymentIds: new Set(
        transactions
          .filter(({ description, operationType }) => possibleInvoicePayment(description, operationType))
          .map(({ id }) => id),
      ),
    };
  }

  return {
    kind: "card" as const,
    rows: cardReviewRows(transactions, firstDay, lastDay).filter(({ posted }) => posted),
  };
}

type HistoryRows = ReturnType<typeof pluggyHistoryRows>;

export function pluggyHistoryDigest(
  link: HistoryLink,
  { firstDay, lastDay }: PluggySyncRange,
  statements: HistoryRows,
) {
  const rows =
    statements.kind === "bank"
      ? statements.rows.map((row) => [
          row.externalId,
          row.date,
          row.description,
          row.detail,
          row.amountCents,
          row.balanceCents,
          statements.invoicePaymentIds.has(row.externalId),
        ])
      : statements.rows.map((row) => [
          row.externalId,
          row.pluggyId,
          row.date,
          row.description,
          row.amountCents,
          row.issue,
          row.installment,
        ]);

  return createHash("sha256")
    .update(
      JSON.stringify([
        "pluggy-history-v1",
        link.userId,
        link.id,
        link.itemId,
        link.providerAccountId,
        link.bankAccountId,
        link.creditCardId,
        firstDay,
        lastDay,
        statements.kind,
        rows.map((row) => JSON.stringify(row)).sort(),
      ]),
    )
    .digest("base64url");
}

export function summarizePluggyHistory(statements: HistoryRows) {
  const rows =
    statements.kind === "bank"
      ? statements.rows.map(({ date, amountCents, description, detail }) => ({
          date,
          amountCents,
          description: statementDescription({ description, detail }),
        }))
      : statements.rows.map(({ date, amountCents, description, issue }) => ({
          date,
          amountCents: issue === "refund" ? -amountCents : amountCents,
          description,
        }));
  return {
    kind: statements.kind,
    rows: rows.sort((left, right) => right.date.localeCompare(left.date)).slice(0, PREVIEW_ROWS),
    rowCount: rows.length,
  };
}
