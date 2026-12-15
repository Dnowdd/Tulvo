import "server-only";

import { pluggyGet } from "./client";
import { pluggyToday } from "./statement";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INLINE_UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const DATE =
  /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?)?$/;
const MAX_PAGES = 8;
const MAX_PAGE_ROWS = 300;
const MAX_LOANS = 300;
const MAX_HISTORY_ROWS = 360;
const MAX_CENTS = 99_999_999_999_999;
const PERIODICITY: Readonly<Record<string, string>> = {
  WEEK: "WEEKLY",
  SEMANA: "WEEKLY",
  MONTH: "MONTHLY",
  MES: "MONTHLY",
  YEAR: "YEARLY",
  ANO: "YEARLY",
};

export type PluggyLoan = {
  id: string;
  itemId: string;
  name: string;
  kind: "LOAN" | "FINANCING" | "INVOICE_FINANCING" | "UNARRANGED_ACCOUNT_OVERDRAFT";
  outstandingCents: number | null;
  contractAmountCents: number | null;
  firstDueDay: string | null;
  finalDueDay: string | null;
  installments: {
    total: number | null;
    paid: number | null;
    due: number | null;
    pastDue: number | null;
  };
  irregularPayments: { dueDay: string; amountCents: number }[];
  payments: { paidDay: string; paidCents: number }[];
};

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function uuid(value: unknown) {
  return typeof value === "string" && UUID.test(value) ? value.toLowerCase() : null;
}

function day(value: unknown) {
  if (typeof value !== "string" || !DATE.test(value)) return null;
  const parsed = new Date(value.slice(0, 10));
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value.slice(0, 10)
    ? value.slice(0, 10)
    : null;
}

function civilDay(value: unknown) {
  return typeof value === "string" && day(value) === value ? value : null;
}

function whole(value: unknown, max = Number.MAX_SAFE_INTEGER) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= max ? value : null;
}

function cents(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > MAX_CENTS / 100) return null;
  const [coefficient, exponent = "0"] = String(value).split("e");
  return whole(Math.round(Number(`${coefficient}e${Number(exponent) + 2}`)), MAX_CENTS);
}

function productName(value: unknown) {
  if (typeof value !== "string" || value.length > 240) return null;
  const name = value
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .replace(INLINE_UUID, " ")
    .replace(/[^\s]+@[^\s]+/g, " ")
    .replace(/[0-9](?:[. /-]?[0-9]){3,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /\p{L}/u.test(name) ? name.slice(0, 100) : null;
}

function kind(value: unknown): PluggyLoan["kind"] | null {
  switch (value) {
    case "LOAN":
    case "FINANCING":
    case "INVOICE_FINANCING":
    case "UNARRANGED_ACCOUNT_OVERDRAFT":
      return value;
    default:
      return null;
  }
}

function readRows<T>(value: unknown, normalize: (row: Record<string, unknown>) => T | null) {
  if (value == null) return { rows: [], partial: false };
  if (!Array.isArray(value)) return { rows: [], partial: true };
  const rows: T[] = [];
  for (const entry of value.slice(0, MAX_HISTORY_ROWS)) {
    const row = record(entry);
    const normalized = row && normalize(row);
    if (normalized) rows.push(normalized);
  }
  return { rows, partial: value.length > MAX_HISTORY_ROWS };
}

function normalizedLoan(value: unknown, itemId: string, today: string) {
  const row = record(value);
  const resourceId = uuid(row?.id);
  const loanKind = kind(row?.kind);
  if (!row || !resourceId || !loanKind || uuid(row.itemId) !== uuid(itemId)) return null;
  const originalName = typeof row.productName === "string" ? row.productName.toLowerCase() : "";
  const sensitiveProductName = [row.contractNumber, row.ipocCode, row.cnpjConsignee, row.id, row.itemId].some(
    (identifier) =>
      typeof identifier === "string" && identifier.length >= 4 && originalName.includes(identifier.toLowerCase()),
  );

  const installments = record(row.installments);
  const paymentData = record(row.payments);
  const brl = row.currencyCode === "BRL";
  const irregular = readRows(installments?.balloonPayments, (entry) => {
    const amount = record(entry.amount);
    const dueDay = day(entry.dueDate);
    const amountCents = cents(amount?.value);
    return amount?.currencyCode === "BRL" && dueDay && amountCents !== null && amountCents > 0
      ? { dueDay, amountCents }
      : null;
  });
  const releases = readRows(paymentData?.releases, (entry) => {
    const paidDay = day(entry.paidDate);
    const paidCents = cents(entry.paidAmount);
    return entry.currencyCode === "BRL" && paidDay && paidDay <= today && paidCents !== null && paidCents > 0
      ? { paidDay, paidCents }
      : null;
  });
  const unit = installments?.typeNumberOfInstallments;
  const regularFrequency = typeof unit === "string" && Object.hasOwn(PERIODICITY, unit) ? PERIODICITY[unit] : null;
  const loan: PluggyLoan = {
    id: `${itemId}:${resourceId}`,
    itemId,
    name: sensitiveProductName ? loanKind : (productName(row.productName) ?? loanKind),
    kind: loanKind,
    outstandingCents: brl ? cents(paymentData?.contractOutstandingBalance) : null,
    contractAmountCents: brl ? cents(row.contractAmount) : null,
    firstDueDay: day(row.firstInstallmentDueDate),
    finalDueDay: day(row.dueDate),
    installments: {
      total:
        regularFrequency && row.installmentPeriodicity === regularFrequency
          ? whole(installments?.totalNumberOfInstallments)
          : null,
      paid: whole(installments?.paidInstallments),
      due: whole(installments?.dueInstallments),
      pastDue: whole(installments?.pastDueInstallments),
    },
    irregularPayments: irregular.rows.sort((a, b) => a.dueDay.localeCompare(b.dueDay) || a.amountCents - b.amountCents),
    payments: releases.rows.sort((a, b) => b.paidDay.localeCompare(a.paidDay) || a.paidCents - b.paidCents),
  };
  return { loan, partial: irregular.partial || releases.partial };
}

export function readPluggyLoan(value: unknown, itemId: string): PluggyLoan | null {
  const row = record(value);
  const prefix = `${itemId}:`;
  const resourceId =
    typeof row?.id === "string" && row.id.startsWith(prefix) ? uuid(row.id.slice(prefix.length)) : null;
  const loanKind = kind(row?.kind);
  if (!row || !uuid(itemId) || !resourceId || row.itemId !== itemId || !loanKind) return null;
  const installments = record(row.installments);
  const irregular = readRows(row.irregularPayments, (entry) => {
    const dueDay = civilDay(entry.dueDay);
    const amountCents = whole(entry.amountCents, MAX_CENTS);
    return dueDay && amountCents !== null && amountCents > 0 ? { dueDay, amountCents } : null;
  });
  const today = pluggyToday();
  const payments = readRows(row.payments, (entry) => {
    const paidDay = civilDay(entry.paidDay);
    const paidCents = whole(entry.paidCents, MAX_CENTS);
    return paidDay && paidDay <= today && paidCents !== null && paidCents > 0 ? { paidDay, paidCents } : null;
  });

  return {
    id: `${prefix}${resourceId}`,
    itemId,
    name: productName(row.name) ?? loanKind,
    kind: loanKind,
    outstandingCents: whole(row.outstandingCents, MAX_CENTS),
    contractAmountCents: whole(row.contractAmountCents, MAX_CENTS),
    firstDueDay: civilDay(row.firstDueDay),
    finalDueDay: civilDay(row.finalDueDay),
    installments: {
      total: whole(installments?.total),
      paid: whole(installments?.paid),
      due: whole(installments?.due),
      pastDue: whole(installments?.pastDue),
    },
    irregularPayments: irregular.rows,
    payments: payments.rows,
  };
}

async function fetchPage(apiKey: string, itemId: string, page: number, signal: AbortSignal) {
  const params = new URLSearchParams({ itemId });
  if (page > 1) params.set("page", String(page));
  const response = record(await pluggyGet<unknown>(`/loans?${params}`, apiKey, signal));
  const total = whole(response?.total);
  const totalPages = whole(response?.totalPages);
  if (
    !response ||
    response.page !== page ||
    !Array.isArray(response.results) ||
    total === null ||
    totalPages === null ||
    (total === 0 && (response.results.length !== 0 || totalPages > 1)) ||
    (total > 0 && (totalPages < page || response.results.length === 0 || response.results.length > total))
  ) {
    throw new Error("Invalid Pluggy loan page");
  }
  return { total, totalPages, results: response.results as unknown[] };
}

export async function fetchPluggyLoans(
  apiKey: string,
  itemId: string,
): Promise<{ loans: PluggyLoan[]; partial: boolean }> {
  if (!uuid(itemId)) throw new Error("Invalid Pluggy loan item");
  const signal = AbortSignal.timeout(25_000);
  const today = pluggyToday();
  const loans = new Map<string, PluggyLoan>();
  const conflicts = new Set<string>();
  let partial = false;
  let finished = false;
  let expectedTotal: number | undefined;
  let expectedPages: number | undefined;

  for (let page = 1; page <= MAX_PAGES; page++) {
    const data = await fetchPage(apiKey, itemId, page, signal).catch((error: unknown) => {
      if (page === 1) throw error;
      return null;
    });
    if (!data || (page > 1 && (data.total !== expectedTotal || data.totalPages !== expectedPages))) break;
    expectedTotal = data.total;
    expectedPages = data.totalPages;
    partial ||= data.results.length > MAX_PAGE_ROWS;
    for (const raw of data.results.slice(0, MAX_PAGE_ROWS)) {
      const result = normalizedLoan(raw, itemId, today);
      if (!result) {
        partial = true;
        continue;
      }
      const { loan } = result;
      partial ||= result.partial;
      const existing = loans.get(loan.id);
      if (existing && JSON.stringify(existing) !== JSON.stringify(loan)) conflicts.add(loan.id);
      loans.set(loan.id, loan);
    }
    if (page >= data.totalPages) {
      finished = true;
      break;
    }
  }

  const ordered = [...loans.values()].filter(({ id }) => !conflicts.has(id)).sort((a, b) => a.id.localeCompare(b.id));
  return {
    loans: ordered.slice(0, MAX_LOANS),
    partial: partial || !finished || conflicts.size > 0 || loans.size !== expectedTotal || ordered.length > MAX_LOANS,
  };
}
