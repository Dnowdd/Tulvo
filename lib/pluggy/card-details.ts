import "server-only";

import { PluggyError, pluggyGet, type PluggyAccount } from "./client";

const BILL_PAGE_SIZE = 50;
const MAX_BILL_PAGES = 4;
const MAX_VISIBLE_BILLS = 24;

type SnapshotStatus = "available" | "unavailable" | "error";

type CardAccountDetails = {
  network: string | null;
  creditLimit: number | null;
  availableCreditLimit: number | null;
  closingDate: string | null;
  dueDate: string | null;
};

type ReportedBillPayment = "full" | "minimum" | "reported" | null;

export type PluggyReportedBill = {
  id: string;
  dueDate: string;
  closingDate: string | null;
  total: number;
  minimumPayment: number | null;
  payment: ReportedBillPayment;
};

type CardProduct<T> = {
  status: SnapshotStatus;
  updatedAt: string | null;
  data: T | null;
};

export type PluggyCardSnapshot = {
  account: CardProduct<CardAccountDetails>;
  bills: CardProduct<PluggyReportedBill[]>;
};

function record(value: unknown) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function finiteNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function smallText(value: unknown, max = 80) {
  return typeof value === "string" && value.trim() && value.length <= max ? value.trim() : null;
}

function dateOnly(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)) return null;
  const day = value.slice(0, 10);
  const parsed = new Date(day);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day ? day : null;
}

function timestamp(value: unknown) {
  if (typeof value !== "string" || !dateOnly(value)) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

function readAccountDetails(data: unknown) {
  const account = record(data);
  if (!account) return null;
  const details = {
    network: smallText(account.network),
    creditLimit: finiteNumber(account.creditLimit),
    availableCreditLimit: finiteNumber(account.availableCreditLimit),
    closingDate: dateOnly(account.closingDate),
    dueDate: dateOnly(account.dueDate),
  };
  return Object.values(details).every((value) => value === null) ? null : details;
}

function readBill(value: unknown): PluggyReportedBill | null {
  const bill = record(value);
  const dueDate = dateOnly(bill?.dueDate);
  const id = smallText(bill?.id, 100);
  const total = finiteNumber(bill?.total);
  if (!bill || !dueDate || !id || total === null) return null;
  return {
    id,
    dueDate,
    total,
    closingDate: dateOnly(bill.closingDate),
    minimumPayment: finiteNumber(bill.minimumPayment),
    payment: bill.payment === "full" || bill.payment === "minimum" || bill.payment === "reported" ? bill.payment : null,
  };
}

function readProduct<T>(value: unknown, readData: (data: unknown) => T | null): CardProduct<T> {
  const product = record(value);
  const data = readData(product?.data);
  const status = product?.status;
  return {
    data,
    updatedAt: timestamp(product?.updatedAt),
    status: status === "error" || status === "unavailable" ? status : data ? "available" : "unavailable",
  };
}

function readBills(value: unknown) {
  if (!Array.isArray(value)) return null;
  return value.slice(0, MAX_VISIBLE_BILLS).flatMap((item) => {
    const bill = readBill(item);
    return bill ? [bill] : [];
  });
}

export function readPluggyCardSnapshot(value: unknown): PluggyCardSnapshot | null {
  const snapshot = record(value);
  if (!snapshot) return null;
  return { account: readProduct(snapshot.account, readAccountDetails), bills: readProduct(snapshot.bills, readBills) };
}

function accountDetails(value: unknown) {
  const account = record(value);
  const data = record(account?.creditData);
  return readAccountDetails({
    network: smallText(data?.brand === "OTHER" ? data.brandAdditionalInfo : data?.brand),
    creditLimit: data?.creditLimit,
    availableCreditLimit: data?.availableCreditLimit,
    closingDate: data?.balanceCloseDate,
    dueDate: data?.balanceDueDate,
  });
}

function paymentReported(value: unknown): ReportedBillPayment {
  if (!Array.isArray(value)) return null;
  const payments = value.filter((item) => {
    const payment = record(item);
    return payment?.currencyCode === "BRL" && (finiteNumber(payment.amount) ?? 0) > 0;
  });
  if (payments.some((item) => record(item)?.valueType === "FULL_PAYMENT")) return "full";
  if (payments.some((item) => record(item)?.valueType === "MINIMUM_PAYMENT")) return "minimum";
  return payments.length ? "reported" : null;
}

function normalizeBill(value: unknown) {
  const bill = record(value);
  if (bill?.totalAmountCurrencyCode !== "BRL") return null;
  return readBill({
    id: bill.id,
    dueDate: bill.dueDate,
    closingDate: bill.billClosingDate,
    total: bill.totalAmount,
    minimumPayment: bill.minimumPaymentAmount,
    payment: paymentReported(bill.payments),
  });
}

async function fetchCardAccount(apiKey: string, account: PluggyAccount) {
  const listed = accountDetails(account);
  if (listed) return { data: listed, updatedAt: timestamp(record(account)?.updatedAt) };

  const detailed = record(await pluggyGet<unknown>(`/accounts/${encodeURIComponent(account.id)}`, apiKey));
  if (detailed?.id !== account.id || detailed.type !== "CREDIT" || detailed.subtype !== "CREDIT_CARD") {
    throw new Error("Invalid card account response");
  }
  return { data: accountDetails(detailed), updatedAt: timestamp(detailed.updatedAt) };
}

export async function fetchPluggyCardBillRecords(apiKey: string, accountId: string, signal?: AbortSignal) {
  const rows: unknown[] = [];
  let lastPage = 1;
  for (let page = 1; page <= lastPage; page++) {
    const params = new URLSearchParams({ accountId, page: String(page), pageSize: String(BILL_PAGE_SIZE) });
    const payload = record(await pluggyGet<unknown>(`/bills?${params}`, apiKey, signal));
    const totalPages = finiteNumber(payload?.totalPages);
    if (
      !payload ||
      !Array.isArray(payload.results) ||
      totalPages === null ||
      !Number.isInteger(totalPages) ||
      totalPages < 0 ||
      totalPages > MAX_BILL_PAGES ||
      (page > 1 && totalPages !== lastPage) ||
      payload.results.length > BILL_PAGE_SIZE ||
      payload.page !== page
    ) {
      throw new Error("Invalid card bill response");
    }
    lastPage = totalPages;
    rows.push(...payload.results);
  }
  return rows;
}

async function fetchCardBills(apiKey: string, accountId: string) {
  const bills = new Map<string, PluggyReportedBill>();
  for (const item of await fetchPluggyCardBillRecords(apiKey, accountId)) {
    const bill = normalizeBill(item);
    if (bill) bills.set(bill.id, bill);
  }
  return [...bills.values()]
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate) || b.id.localeCompare(a.id))
    .slice(0, MAX_VISIBLE_BILLS);
}

function product<T>(data: T | null, updatedAt: string | null): CardProduct<T> {
  return { data, updatedAt, status: data === null ? "unavailable" : "available" };
}

function failedProduct<T>(error: unknown, previous?: CardProduct<T>): CardProduct<T> {
  const status =
    error instanceof PluggyError && (error.status === 403 || error.status === 404 || error.status === 422)
      ? "unavailable"
      : "error";
  return { data: previous?.data ?? null, updatedAt: previous?.updatedAt ?? null, status };
}

export async function loadPluggyCardSnapshot(
  apiKey: string,
  account: PluggyAccount,
  previous: unknown,
): Promise<PluggyCardSnapshot> {
  const old = readPluggyCardSnapshot(previous);
  const [details, bills] = await Promise.allSettled([
    fetchCardAccount(apiKey, account),
    fetchCardBills(apiKey, account.id),
  ]);
  const now = new Date().toISOString();
  return {
    account:
      details.status === "fulfilled"
        ? product(details.value.data, details.value.updatedAt)
        : failedProduct(details.reason, old?.account),
    bills: bills.status === "fulfilled" ? product(bills.value, now) : failedProduct(bills.reason, old?.bills),
  };
}
