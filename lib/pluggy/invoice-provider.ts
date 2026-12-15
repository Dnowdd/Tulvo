import "server-only";

import { fetchPluggyCardBillRecords } from "./card-details";
import { pluggyGet } from "./client";
import {
  invoiceRecord,
  normalizePluggyCardAuthorizations,
  normalizePluggyInvoiceBills,
  normalizePluggyInvoiceRows,
  type PluggyInvoiceEvidence,
} from "./invoice-evidence";

const MAX_TRANSACTION_PAGES = 8;
const MAX_PAGE_SIZE = 500;

function nextInvoiceCursor(value: unknown, accountId: string) {
  if (typeof value !== "string" || !value.startsWith("?") || value.length > 4096 || value.includes("#")) {
    throw new Error("Invalid invoice page cursor");
  }

  const params = new URLSearchParams(value);
  const accounts = params.getAll("accountId");
  const cursors = params.getAll("after");
  if (
    accounts.length > 1 ||
    (accounts[0] !== undefined && accounts[0] !== accountId) ||
    cursors.length !== 1 ||
    !cursors[0] ||
    cursors[0].length > 2_048
  ) {
    throw new Error("Invalid invoice page cursor");
  }

  return cursors[0];
}

async function fetchInvoiceTransactions(apiKey: string, accountId: string, signal: AbortSignal) {
  const rows: unknown[] = [];
  const seen = new Set<string>();
  const params = new URLSearchParams({ accountId });

  for (let page = 0; page < MAX_TRANSACTION_PAGES; page++) {
    const payload = invoiceRecord(await pluggyGet<unknown>(`/v2/transactions?${params}`, apiKey, signal));
    if (!Array.isArray(payload?.results) || payload.results.length > MAX_PAGE_SIZE) {
      throw new Error("Invalid invoice transaction page");
    }

    rows.push(...payload.results);
    if (payload.next === null) return { rows, complete: true };

    const cursor = nextInvoiceCursor(payload.next, accountId);
    if (seen.has(cursor)) throw new Error("Duplicate invoice page cursor");
    seen.add(cursor);
    params.set("after", cursor);
  }

  return { rows, complete: false };
}

export async function fetchPluggyInvoiceEvidence(
  apiKey: string,
  accountId: string,
  signal: AbortSignal,
  sourceComplete: boolean,
): Promise<PluggyInvoiceEvidence> {
  const { bills, complete: billsComplete } = normalizePluggyInvoiceBills(
    await fetchPluggyCardBillRecords(apiKey, accountId, signal),
    accountId,
  );
  const transactions = await fetchInvoiceTransactions(apiKey, accountId, signal);
  const {
    rows,
    unbilledInstallments,
    complete: rowsComplete,
  } = normalizePluggyInvoiceRows(transactions.rows, accountId, bills);
  const pending = normalizePluggyCardAuthorizations(transactions.rows, accountId);

  return {
    collectedAt: new Date().toISOString(),
    complete: sourceComplete && billsComplete && transactions.complete && rowsComplete,
    bills,
    rows,
    unbilledInstallments,
    pending: { ...pending, complete: pending.complete && sourceComplete && transactions.complete },
  };
}
