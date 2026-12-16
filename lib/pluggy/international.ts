import "server-only";

import { pluggyGet } from "./client";
import { pluggyDay, pluggyToday } from "./statement";

const UUID_TEXT = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID = new RegExp(`^${UUID_TEXT}$`, "i");
const INLINE_UUID = new RegExp(UUID_TEXT, "gi");
const CURRENCIES = new Set(Intl.supportedValuesOf("currency"));
const MAX_ACCOUNT_PAGES = 4;
const ACCOUNT_PAGE_SIZE = 50;
const MAX_ACCOUNTS = 12;
const MAX_TRANSACTION_PAGES = 4;
const MAX_TRANSACTION_PAGE_SIZE = 500;
const MAX_TRANSACTIONS = 300;
const MAX_AMOUNT = 999_999_999_999;
const PRIVATE_TRANSFER = new Set(["PIX", "TED", "DOC", "TRANSFERENCIA_MESMA_INSTITUICAO"]);

export type InternationalTransaction = {
  id: string;
  day: string;
  description: string;
  originalCurrency: string;
  originalAmount: number;
  accountAmount: number | null;
  brlAmount: number | null;
  effectiveRate: number | null;
};

export type InternationalAccount = {
  id: string;
  itemId: string;
  name: string;
  currency: string;
  balance: number | null;
  transactions: InternationalTransaction[];
  transactionsPartial: boolean;
};

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function uuid(value: unknown) {
  return typeof value === "string" && UUID.test(value) ? value.toLowerCase() : null;
}

function currency(value: unknown) {
  return typeof value === "string" && CURRENCIES.has(value) ? value : null;
}

function amount(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= MAX_AMOUNT ? value : null;
}

function validDay(value: unknown): value is string {
  return (
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toJSON()?.slice(0, 10) === value
  );
}

function transactionDay(value: unknown) {
  if (
    typeof value !== "string" ||
    !validDay(value.slice(0, 10)) ||
    !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)
  )
    return null;
  return pluggyDay(value);
}

function cleanText(value: unknown, fallback: string) {
  if (typeof value !== "string" || value.length > 512) return fallback;
  const clean = value
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .replace(INLINE_UUID, " ")
    .replace(/[^\s]+@[^\s]+/g, " ")
    .replace(/\p{N}+(?:[ ./-]+\p{N}+)*/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /\p{L}/u.test(clean) ? clean.slice(0, 100) : fallback;
}

function transactionDescription(value: unknown) {
  const description = cleanText(value, "Transaction");
  const transfer = /\b(?:pix|ted|doc|transf(?:er(?:[eê]ncia)?)?|wire(?: transfer)?|remessa)\b/i.exec(description);
  if (/\b(?:received from|paid to|recebido de|enviado para)\b/i.test(description)) return "Transfer";
  return transfer ? transfer[0] : description;
}

function monetaryFields(originalCurrency: string, originalAmount: number, accountCurrency: string, converted: unknown) {
  const explicit = amount(converted);
  const accountAmount =
    explicit !== null && (explicit === 0 || originalAmount === 0 || Math.sign(explicit) === Math.sign(originalAmount))
      ? explicit
      : null;
  const brlAmount = originalCurrency === "BRL" ? originalAmount : accountCurrency === "BRL" ? accountAmount : null;
  const ratio =
    accountAmount && originalAmount && accountCurrency !== originalCurrency
      ? Math.abs(originalCurrency === "BRL" ? originalAmount / accountAmount : accountAmount / originalAmount)
      : null;
  return {
    accountAmount,
    brlAmount,
    effectiveRate: ratio !== null && Number.isFinite(ratio) && ratio > 0 ? ratio : null,
  };
}

function normalizedTransaction(
  value: unknown,
  accountId: string,
  itemId: string,
  accountCurrency: string,
  fromDay: string,
  today: string,
): InternationalTransaction | false | null {
  const row = record(value);
  if (!row || uuid(row.accountId) !== accountId || (row.itemId != null && uuid(row.itemId) !== uuid(itemId)))
    return null;
  if (row.status === "PENDING") return false;
  if (row.status != null && row.status !== "POSTED") return null;
  const id = uuid(row.id);
  const day = transactionDay(row.date);
  const originalAmount = amount(row.amount);
  const originalCurrency = currency(row.currencyCode);
  if (!id || !day || originalAmount === null || !originalCurrency) return null;
  if (day < fromDay || day > today) return false;
  return {
    id,
    day,
    description:
      typeof row.operationType === "string" && PRIVATE_TRANSFER.has(row.operationType)
        ? row.operationType === "TRANSFERENCIA_MESMA_INSTITUICAO"
          ? "Transfer"
          : row.operationType
        : transactionDescription(row.description),
    originalCurrency,
    originalAmount,
    ...monetaryFields(originalCurrency, originalAmount, accountCurrency, row.amountInAccountCurrency),
  };
}

function nextCursor(value: unknown, accountId: string, fromDay: string, today: string) {
  if (typeof value !== "string" || !value.startsWith("?") || value.length > 4096 || value.includes("#")) return null;
  const params = new URLSearchParams(value);
  const cursors = params.getAll("after");
  const ids = params.getAll("accountId");
  const since = params.getAll("dateFrom");
  const until = params.getAll("dateTo");
  if (
    cursors.length !== 1 ||
    cursors[0].length === 0 ||
    cursors[0].length > 2048 ||
    ids.length !== 1 ||
    uuid(ids[0]) !== accountId ||
    since.length > 1 ||
    (since[0] !== undefined && since[0] !== fromDay) ||
    until.length > 1 ||
    (until[0] !== undefined && until[0] !== today) ||
    [...params.keys()].some((key) => !["accountId", "dateFrom", "dateTo", "after"].includes(key))
  )
    return null;
  return cursors[0];
}

function appendUnique<T extends { id: string }>(rows: Map<string, T>, conflicts: Set<string>, row: T) {
  const previous = rows.get(row.id);
  if (previous && JSON.stringify(previous) !== JSON.stringify(row)) conflicts.add(row.id);
  else if (!previous) rows.set(row.id, row);
}

function sortedTransactions(rows: Map<string, InternationalTransaction>, conflicts: Set<string>) {
  return [...rows.values()]
    .filter(({ id }) => !conflicts.has(id))
    .sort((a, b) => b.day.localeCompare(a.day) || a.id.localeCompare(b.id));
}

async function fetchTransactions(
  apiKey: string,
  rawAccountId: string,
  account: InternationalAccount,
  fromDay: string,
  today: string,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ accountId: rawAccountId, dateFrom: fromDay, dateTo: today });
  const visited = new Set<string>();
  const rows = new Map<string, InternationalTransaction>();
  const conflicts = new Set<string>();
  let partial = false;
  let finished = false;
  for (let page = 0; page < MAX_TRANSACTION_PAGES; page++) {
    let response: Record<string, unknown> | null;
    try {
      response = record(await pluggyGet<unknown>(`/v2/transactions?${params}`, apiKey, signal));
    } catch {
      break;
    }
    if (!Array.isArray(response?.results) || response.results.length > MAX_TRANSACTION_PAGE_SIZE) break;
    for (const raw of response.results) {
      const normalized = normalizedTransaction(raw, rawAccountId, account.itemId, account.currency, fromDay, today);
      if (normalized) appendUnique(rows, conflicts, normalized);
      else if (normalized === null) partial = true;
    }
    if (response.next === null) {
      finished = true;
      break;
    }
    const cursor = nextCursor(response.next, rawAccountId, fromDay, today);
    if (!cursor || visited.has(cursor)) break;
    visited.add(cursor);
    params.set("after", cursor);
  }

  const ordered = sortedTransactions(rows, conflicts);
  return {
    transactions: ordered.slice(0, MAX_TRANSACTIONS),
    transactionsPartial: partial || !finished || conflicts.size > 0 || ordered.length > MAX_TRANSACTIONS,
  };
}

function normalizedAccount(value: unknown, itemId: string): InternationalAccount | false | null {
  const row = record(value);
  const accountId = uuid(row?.id);
  if (!row || !accountId || uuid(row.itemId) !== uuid(itemId)) return null;
  if (row.type === "CREDIT" || (row.type === "BANK" && row.currencyCode === "BRL")) return false;
  const code = currency(row.currencyCode);
  if (row.type !== "BANK" || !code) return null;
  const rawName = typeof row.name === "string" ? row.name : "";
  const hasOwner =
    typeof row.owner === "string" &&
    row.owner.trim().length > 2 &&
    rawName.toLowerCase().includes(row.owner.trim().toLowerCase());
  return {
    id: `${itemId}:${accountId}`,
    itemId,
    name: hasOwner ? code : cleanText(rawName, code),
    currency: code,
    balance: amount(row.balance),
    transactions: [],
    transactionsPartial: false,
  };
}

function whole(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export async function fetchInternationalAccounts(apiKey: string, itemId: string, fromDay: string) {
  const today = pluggyToday();
  if (!uuid(itemId) || !validDay(fromDay) || fromDay > today) throw new Error("Invalid Pluggy international query");
  const signal = AbortSignal.timeout(25_000);
  const accounts = new Map<string, InternationalAccount>();
  const seen = new Map<string, InternationalAccount | false | null>();
  const conflicts = new Set<string>();
  let partial = false;
  let finished = false;
  let total: number | undefined;
  let pageCount: number | undefined;

  for (let page = 1; page <= MAX_ACCOUNT_PAGES; page++) {
    const params = new URLSearchParams({
      itemId,
      type: "BANK",
      page: String(page),
      pageSize: String(ACCOUNT_PAGE_SIZE),
    });
    try {
      const response = record(await pluggyGet<unknown>(`/accounts?${params}`, apiKey, signal));
      if (
        response?.page !== page ||
        !whole(response.total) ||
        !whole(response.totalPages) ||
        !Array.isArray(response.results) ||
        response.results.length > ACCOUNT_PAGE_SIZE ||
        (response.total > 0 && (response.totalPages < page || !response.results.length)) ||
        (response.total === 0 && (response.results.length > 0 || response.totalPages > 1)) ||
        (total !== undefined && (total !== response.total || pageCount !== response.totalPages))
      )
        throw new Error("Invalid Pluggy international account page");
      total = response.total;
      pageCount = response.totalPages;
      for (const raw of response.results) {
        const account = normalizedAccount(raw, itemId);
        const rawId = uuid(record(raw)?.id);
        if (!rawId || account === null) partial = true;
        if (rawId) {
          if (seen.has(rawId) && JSON.stringify(seen.get(rawId)) !== JSON.stringify(account)) conflicts.add(rawId);
          else seen.set(rawId, account);
        }
        if (account) accounts.set(account.id, account);
      }
      if (page >= response.totalPages) {
        finished = true;
        break;
      }
    } catch (error) {
      if (page === 1) throw error;
      break;
    }
  }

  const sorted = [...accounts.values()]
    .filter(({ id }) => !conflicts.has(id.slice(itemId.length + 1)))
    .sort((a, b) => a.id.localeCompare(b.id));
  const results: InternationalAccount[] = [];
  for (let index = 0; index < Math.min(sorted.length, MAX_ACCOUNTS); index += 3) {
    const next = sorted.slice(index, Math.min(index + 3, MAX_ACCOUNTS));
    const settled = await Promise.all(
      next.map(async (account) => ({
        ...account,
        ...(await fetchTransactions(apiKey, account.id.slice(itemId.length + 1), account, fromDay, today, signal)),
      })),
    );
    results.push(...settled);
  }

  return {
    accounts: results,
    partial:
      partial ||
      !finished ||
      seen.size !== total ||
      conflicts.size > 0 ||
      sorted.length > MAX_ACCOUNTS ||
      results.some(({ transactionsPartial }) => transactionsPartial),
  };
}

export function readInternationalAccount(value: unknown, itemId: string): InternationalAccount | null {
  const row = record(value);
  const code = currency(row?.currency);
  const prefix = `${itemId}:`;
  const id = typeof row?.id === "string" && row.id.startsWith(prefix) ? uuid(row.id.slice(prefix.length)) : null;
  if (!row || !uuid(itemId) || row.itemId !== itemId || !id || !code || code === "BRL") return null;
  const rows = new Map<string, InternationalTransaction>();
  const conflicts = new Set<string>();
  const source = Array.isArray(row.transactions) ? row.transactions : [];
  const today = pluggyToday();
  let partial =
    row.transactionsPartial !== false || !Array.isArray(row.transactions) || source.length > MAX_TRANSACTIONS;
  for (const raw of source.slice(0, MAX_TRANSACTIONS)) {
    const data = record(raw);
    const transactionId = uuid(data?.id);
    const originalCurrency = currency(data?.originalCurrency);
    const originalAmount = amount(data?.originalAmount);
    if (
      !data ||
      !transactionId ||
      !originalCurrency ||
      originalAmount === null ||
      !validDay(data.day) ||
      data.day > today
    ) {
      partial = true;
      continue;
    }
    appendUnique(rows, conflicts, {
      id: transactionId,
      day: data.day,
      description: transactionDescription(data.description),
      originalCurrency,
      originalAmount,
      ...monetaryFields(originalCurrency, originalAmount, code, data.accountAmount),
    });
  }
  return {
    id: `${prefix}${id}`,
    itemId,
    name: cleanText(row.name, code),
    currency: code,
    balance: amount(row.balance),
    transactions: sortedTransactions(rows, conflicts),
    transactionsPartial: partial || conflicts.size > 0,
  };
}
