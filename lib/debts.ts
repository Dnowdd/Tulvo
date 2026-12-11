import { getLocale } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { dayLabel, isoDay, todayUtc } from "@/lib/dates";
import type { DebtKind } from "@/lib/generated/prisma/enums";
import { prisma } from "@/lib/prisma";

export interface DebtDTO {
  id: string;
  kind: DebtKind;
  counterpart: string;
  description: string | null;
  amount: number;
  dueDate: string | null;
  dueLabel: string | null;
  settled: boolean;
  settledLabel: string | null;
  overdue: boolean;
}

export interface DebtsData {
  pending: DebtDTO[];
  settled: DebtDTO[];
  toReceive: number;
  toPay: number;
  net: number;
}

export interface DebtsSummary {
  toReceive: number;
  toPay: number;
  net: number;
  count: number;
  items: DebtDTO[];
}

type DebtRow = {
  id: string;
  kind: DebtKind;
  counterpart: string;
  description: string | null;
  amount: { toNumber(): number };
  dueDate: Date | null;
  settledAt: Date | null;
};

function toDTO(row: DebtRow, todayMs: number, locale: Locale): DebtDTO {
  return {
    id: row.id,
    kind: row.kind,
    counterpart: row.counterpart,
    description: row.description,
    amount: row.amount.toNumber(),
    dueDate: row.dueDate ? isoDay(row.dueDate) : null,
    dueLabel: row.dueDate ? dayLabel(row.dueDate, locale) : null,
    settled: row.settledAt != null,
    settledLabel: row.settledAt ? dayLabel(row.settledAt, locale) : null,
    overdue: row.settledAt == null && row.dueDate != null && row.dueDate.getTime() < todayMs,
  };
}

export async function getDebts(userId: string): Promise<DebtsData> {
  const rows = await prisma.debt.findMany({
    where: { userId },
    orderBy: [{ settledAt: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
  });
  const todayMs = todayUtc().getTime();
  const locale = (await getLocale()) as Locale;
  const all = rows.map((row) => toDTO(row, todayMs, locale));

  const pending = all.filter((d) => !d.settled);
  const settled = all.filter((d) => d.settled).sort((a, b) => (a.settledLabel! < b.settledLabel! ? 1 : -1));
  const toReceive = pending.filter((d) => d.kind === "A_RECEBER").reduce((s, d) => s + d.amount, 0);
  const toPay = pending.filter((d) => d.kind === "A_PAGAR").reduce((s, d) => s + d.amount, 0);

  return { pending, settled, toReceive, toPay, net: toReceive - toPay };
}

export async function getDebtsSummary(userId: string): Promise<DebtsSummary> {
  const rows = await prisma.debt.findMany({
    where: { userId, settledAt: null },
    orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
  });
  const todayMs = todayUtc().getTime();
  const locale = (await getLocale()) as Locale;
  const items = rows.map((row) => toDTO(row, todayMs, locale));
  const toReceive = items.filter((d) => d.kind === "A_RECEBER").reduce((s, d) => s + d.amount, 0);
  const toPay = items.filter((d) => d.kind === "A_PAGAR").reduce((s, d) => s + d.amount, 0);

  return { toReceive, toPay, net: toReceive - toPay, count: items.length, items: items.slice(0, 4) };
}
