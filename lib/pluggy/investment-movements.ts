import "server-only";

import { normalizeText } from "@/lib/merchants/match";
import { pluggyGet } from "./client";
import { pluggyToday } from "./statement";

const MAX_PAGES = 8;
const MAX_PAGE_SIZE = 500;
const MAX_MOVEMENTS = 2_000;
const MAX_CENTS = 99_999_999_999_999;
const PAID_EXPENSES = [
  "serviceTax",
  "brokerageFee",
  "incomeTax",
  "other",
  "tradingAssetsNoticeFee",
  "maintenanceFee",
  "settlementFee",
  "clearingFee",
  "stockExchangeFee",
  "custodyFee",
  "operatingFee",
  "iof",
];
const EXPENSE_FIELDS = new Set([...PAID_EXPENSES, "iofProvision"]);

export type PluggyInvestmentMovement = {
  id: string;
  day: string;
  kind: "contribution" | "redemption" | "income" | "maturity";
  grossCents: number;
  cashCents: number | null;
  cashSource: "net" | "grossNoFees" | null;
  description: string | null;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function movementDay(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:$|T.+(?:Z|[+-]\d{2}:\d{2})$)/.test(value)) return null;
  const day = value.slice(0, 10);
  if (!Number.isFinite(Date.parse(value)) || !Number.isFinite(Date.parse(day))) return null;
  return new Date(day).toISOString().slice(0, 10) === day ? day : null;
}

function cents(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const magnitude = Math.round(Math.abs(value) * 100);
  return Number.isSafeInteger(magnitude) && magnitude > 0 && magnitude <= MAX_CENTS ? magnitude : null;
}

function describe(value: unknown) {
  return typeof value === "string"
    ? value
        .replace(/[\p{Cc}\p{Cf}]/gu, " ")
        .trim()
        .slice(0, 180) || null
    : null;
}

function cashValue(row: Record<string, unknown>, grossCents: number) {
  const net = cents(row.netAmount);
  if (net !== null) return { cashCents: net, cashSource: "net" as const };
  const expenses = record(row.expenses);
  if (
    row.netAmount == null &&
    expenses &&
    PAID_EXPENSES.every((key) => Object.hasOwn(expenses, key) && expenses[key] === 0) &&
    Object.keys(expenses).every((key) => EXPENSE_FIELDS.has(key))
  ) {
    return { cashCents: grossCents, cashSource: "grossNoFees" as const };
  }
  return { cashCents: null, cashSource: null };
}

function kindOf(type: unknown, description: string | null): PluggyInvestmentMovement["kind"] | null {
  switch (type) {
    case "BUY":
      return "contribution";
    case "INTEREST":
      return "income";
    case "AMORTIZATION":
      return "redemption";
    case "SELL":
      return /^(?:vencimento|resgate (?:no|por) vencimento)\b/.test(normalizeText(description ?? ""))
        ? "maturity"
        : "redemption";
    default:
      return null;
  }
}

function readMovement(
  value: unknown,
  investmentId: string,
  fromDay: string,
  today: string,
): { status: "invalid" | "omitted" } | { status: "ready"; movement: PluggyInvestmentMovement } {
  const row = record(value);
  if (!row || (row.investmentId != null && row.investmentId !== investmentId)) return { status: "invalid" };
  if ((row.currencyCode != null && row.currencyCode !== "BRL") || row.status === "PENDING")
    return { status: "omitted" };
  if (row.type === "TAX" || row.type === "TRANSFER") return { status: "omitted" };

  const description = describe(row.description);
  const kind = kindOf(row.type, description);
  const operationDay = movementDay(row.date);
  const settlementDay = row.tradeDate == null ? operationDay : movementDay(row.tradeDate);
  const grossCents = cents(row.amount);
  if (
    typeof row.id !== "string" ||
    !/^[\w-]{1,160}$/.test(row.id) ||
    !kind ||
    !operationDay ||
    !settlementDay ||
    grossCents === null ||
    (row.movementType != null && row.movementType !== (kind === "contribution" ? "CREDIT" : "DEBIT"))
  ) {
    return { status: "invalid" };
  }
  if (operationDay < fromDay || operationDay > today || settlementDay > today) return { status: "omitted" };

  return {
    status: "ready",
    movement: {
      id: row.id,
      day: settlementDay,
      kind,
      grossCents,
      ...cashValue(row, grossCents),
      description,
    },
  };
}

function investmentCursor(value: unknown, investmentId: string, fromDay: string) {
  if (typeof value !== "string" || !value.startsWith("?") || value.length > 4096 || value.includes("#"))
    throw new Error("Invalid investment transaction cursor");
  const params = new URLSearchParams(value);
  const cursors = params.getAll("after");
  const date = params.getAll("dateFrom");
  const ids = [...params.getAll("id"), ...params.getAll("investmentId")];
  if (
    cursors.length !== 1 ||
    !cursors[0] ||
    cursors[0].length > 2_048 ||
    date.length > 1 ||
    (date[0] !== undefined && date[0] !== fromDay) ||
    ids.length > 1 ||
    (ids[0] !== undefined && ids[0] !== investmentId)
  ) {
    throw new Error("Invalid investment transaction cursor");
  }
  return cursors[0];
}

export async function fetchPluggyInvestmentMovements(
  apiKey: string,
  investmentId: string,
  fromDay: string,
): Promise<{ movements: PluggyInvestmentMovement[]; partial: boolean }> {
  const today = pluggyToday();
  if (!/^[\w-]{1,160}$/.test(investmentId) || movementDay(fromDay) !== fromDay || fromDay > today) {
    throw new Error("Invalid investment transaction query");
  }

  const path = `/v2/investments/${encodeURIComponent(investmentId)}/transactions`;
  const params = new URLSearchParams({ dateFrom: fromDay });
  const visited = new Set<string>();
  const movements = new Map<string, PluggyInvestmentMovement>();
  const conflicts = new Set<string>();
  const signal = AbortSignal.timeout(25_000);
  let partial = false;
  let finished = false;

  for (let page = 0; page < MAX_PAGES; page++) {
    const data = record(await pluggyGet<unknown>(`${path}?${params}`, apiKey, signal));
    if (!Array.isArray(data?.results) || data.results.length > MAX_PAGE_SIZE) {
      throw new Error("Invalid investment transaction page");
    }
    for (const raw of data.results) {
      const result = readMovement(raw, investmentId, fromDay, today);
      if (result.status !== "ready") {
        partial ||= result.status === "invalid";
        continue;
      }
      const { movement } = result;
      const existing = movements.get(movement.id);
      if (existing && JSON.stringify(existing) !== JSON.stringify(movement)) conflicts.add(movement.id);
      movements.set(movement.id, movement);
    }
    if (data.next === null) {
      finished = true;
      break;
    }
    const cursor = investmentCursor(data.next, investmentId, fromDay);
    if (visited.has(cursor)) throw new Error("Repeated investment transaction cursor");
    visited.add(cursor);
    params.set("after", cursor);
  }

  const ordered = [...movements.values()]
    .filter(({ id }) => !conflicts.has(id))
    .sort((left, right) => right.day.localeCompare(left.day) || left.id.localeCompare(right.id));
  return {
    movements: ordered.slice(0, MAX_MOVEMENTS),
    partial: partial || !finished || conflicts.size > 0 || ordered.length > MAX_MOVEMENTS,
  };
}
