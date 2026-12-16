"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { decryptSecret } from "@/lib/ai/crypto";
import { isoDay, parseDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { PluggyError, pluggyApiKey, pluggyItem } from "@/lib/pluggy/client";
import { PLUGGY_MAX_ITEMS, UUID_PATTERN } from "@/lib/pluggy/config";
import { pluggyAllowedUser } from "@/lib/pluggy/connection";
import {
  fetchInternationalAccounts,
  readInternationalAccount,
  type InternationalAccount,
} from "@/lib/pluggy/international";
import { pluggyToday } from "@/lib/pluggy/statement";
import { pluggySyncIssue } from "@/lib/pluggy/sync-status";
import { prisma } from "@/lib/prisma";

const NAMESPACE = "pluggyInternational.errors";
const WAIT_MS = 60_000;
const DAY_MS = 86_400_000;
const HISTORY_DAYS = 90;
const MAX_ACCOUNTS = 12;
const MAX_TRANSACTIONS = 300;
const CONCURRENCY = 2;
const CURRENCY = /^[A-Z]{3}$/;

type Failure = { ok: false; error: string };
type Mutation = { ok: true } | Failure;
type Account = InternationalAccount & { observedAt: string };
type Item = {
  itemId: string;
  name: string | null;
  status: "ready" | "partial" | "failed";
  collectedAt: string | null;
  accounts: Account[];
};
type Snapshot = { version: 1; clientId: string; checkedAt: string; items: Item[] };

export type PluggyInternationalData = {
  configured: boolean;
  checkedAt: string | null;
  items: (Omit<Item, "accounts"> & { accounts: (Account & { stale: boolean })[] })[];
  rates: { currency: string; rate: number; quotedOn: string; updatedAt: string }[];
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function institutionName(value: unknown) {
  return typeof value === "string"
    ? value
        .replace(/[\p{Cc}\p{Cf}]/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120) || null
    : null;
}

function timestamp(value: unknown, now: number) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  const date = new Date(value);
  return date.getTime() <= now ? date.toISOString() : null;
}

function activeItems(itemIds: readonly string[]) {
  const seen = new Set<string>();
  return itemIds
    .filter((id) => {
      const key = id.toLowerCase();
      if (!UUID_PATTERN.test(id) || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, PLUGGY_MAX_ITEMS);
}

function startDay(today = pluggyToday()) {
  return isoDay(new Date(parseDay(today).getTime() - (HISTORY_DAYS - 1) * DAY_MS));
}

function readSnapshot(value: unknown, clientId: string, itemIds: readonly string[], now = Date.now()): Snapshot | null {
  const data = record(value);
  const checkedAt = timestamp(data?.checkedAt, now);
  if (!data || data.version !== 1 || data.clientId !== clientId || !checkedAt || !Array.isArray(data.items))
    return null;
  const remaining = new Set(activeItems(itemIds));
  const today = pluggyToday(new Date(now));
  const from = startDay(today);
  const items = data.items.slice(0, PLUGGY_MAX_ITEMS).flatMap<Item>((value) => {
    const item = record(value);
    if (!item || typeof item.itemId !== "string" || !remaining.delete(item.itemId) || !Array.isArray(item.accounts))
      return [];
    if (item.status !== "ready" && item.status !== "partial" && item.status !== "failed") return [];
    const collectedAt = timestamp(item.collectedAt, now);
    const unique = new Map<string, Account>();
    const conflicts = new Set<string>();
    let partial = item.accounts.length > MAX_ACCOUNTS;
    for (const value of item.accounts.slice(0, MAX_ACCOUNTS)) {
      const account = readInternationalAccount(value, item.itemId);
      const observedAt = timestamp(record(value)?.observedAt, now);
      if (!account || !observedAt || !collectedAt || observedAt > collectedAt) {
        partial = true;
        continue;
      }
      if (unique.has(account.id)) conflicts.add(account.id);
      else
        unique.set(account.id, {
          ...account,
          observedAt,
          transactions: account.transactions.filter(({ day }) => day >= from && day <= today),
        });
      partial ||= account.transactionsPartial;
    }
    return [
      {
        itemId: item.itemId,
        name: institutionName(item.name),
        collectedAt,
        status: item.status === "ready" && (partial || conflicts.size || !collectedAt) ? "partial" : item.status,
        accounts: [...unique.values()].filter(({ id }) => !conflicts.has(id)),
      },
    ];
  });
  return { version: 1, clientId, checkedAt, items };
}

function validCurrency(value: unknown): value is string {
  return typeof value === "string" && CURRENCY.test(value) && value !== "BRL";
}

function civilDay(value: unknown, today: string): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value >= "1900-01-01" &&
    value <= today &&
    new Date(value).toJSON()?.slice(0, 10) === value
  );
}

function rateDecimal(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0.00000001 || value > 1_000_000_000) return null;
  return value.toFixed(8);
}

function refreshPath() {
  revalidatePath("/open-finance/international");
}

export async function loadPluggyInternational(): Promise<{ ok: true; data: PluggyInternationalData } | Failure> {
  const user = await pluggyAllowedUser();
  const empty = { configured: false, checkedAt: null, items: [], rates: [] };
  if (!user) return { ok: true, data: empty };
  try {
    const settings = await prisma.pluggySettings.findUnique({
      where: { userId: user.id },
      select: {
        clientId: true,
        itemIds: true,
        internationalSnapshot: true,
        internationalRates: {
          where: { userId: user.id },
          orderBy: { currency: "asc" },
          select: { currency: true, rate: true, quotedOn: true, updatedAt: true },
        },
      },
    });
    if (!settings) return { ok: true, data: empty };
    const now = Date.now();
    const itemIds = activeItems(settings.itemIds);
    const snapshot = readSnapshot(settings.internationalSnapshot, settings.clientId, itemIds, now);
    const items = (snapshot?.items ?? []).map((item) => ({
      ...item,
      accounts: item.accounts.map((account) => ({
        ...account,
        stale:
          item.status === "failed" ||
          account.observedAt !== item.collectedAt ||
          now - Date.parse(account.observedAt) > DAY_MS,
      })),
    }));
    const rates = settings.internationalRates.flatMap((row) => {
      const rate = row.rate.toNumber();
      const quotedOn = isoDay(row.quotedOn);
      return validCurrency(row.currency) && rateDecimal(rate) && civilDay(quotedOn, pluggyToday(new Date(now)))
        ? [{ currency: row.currency, rate, quotedOn, updatedAt: row.updatedAt.toISOString() }]
        : [];
    });
    return { ok: true, data: { configured: itemIds.length > 0, checkedAt: snapshot?.checkedAt ?? null, items, rates } };
  } catch {
    const t = await getTranslations(NAMESPACE);
    return { ok: false, error: t("load") };
  }
}

function failedItem(itemId: string, previous?: Item, name = previous?.name ?? null): Item {
  return {
    itemId,
    name,
    status: "failed",
    collectedAt: previous?.collectedAt ?? null,
    accounts: previous?.accounts ?? [],
  };
}

function mergeTransactions(current: InternationalAccount, previous?: Account) {
  if (!current.transactionsPartial || !previous) return current.transactions;
  const reported = new Set(current.transactions.map(({ id }) => id));
  return [...current.transactions, ...previous.transactions.filter(({ id }) => !reported.has(id))]
    .sort((left, right) => right.day.localeCompare(left.day) || left.id.localeCompare(right.id))
    .slice(0, MAX_TRANSACTIONS);
}

async function collect(apiKey: string, itemId: string, from: string, previous?: Item) {
  let name = previous?.name ?? null;
  try {
    const item = await pluggyItem(apiKey, itemId);
    name = institutionName(record(record(item)?.connector)?.name) ?? name;
    const issue = pluggySyncIssue(item);
    if (issue) return { item: failedItem(itemId, previous, name), reconnect: issue === "reconnect" };
    const result = await fetchInternationalAccounts(apiKey, itemId, from);
    const collectedAt = new Date().toISOString();
    const partial = result.partial || result.accounts.length > MAX_ACCOUNTS;
    const remaining = new Map(previous?.accounts.map((account) => [account.id, account]));
    const current = result.accounts.slice(0, MAX_ACCOUNTS).map((account) => {
      const prior = remaining.get(account.id);
      remaining.delete(account.id);
      const sameCurrency = prior?.currency === account.currency ? prior : undefined;
      const balanceMissing = account.balance === null && sameCurrency?.balance != null;
      return {
        ...account,
        balance: balanceMissing ? sameCurrency.balance : account.balance,
        observedAt: balanceMissing ? sameCurrency.observedAt : collectedAt,
        transactions: mergeTransactions(account, sameCurrency),
      };
    });
    return {
      item: {
        itemId,
        name,
        status: partial || result.accounts.some(({ balance }) => balance === null) ? "partial" : "ready",
        collectedAt,
        accounts: [...current, ...(partial ? remaining.values() : [])].slice(0, MAX_ACCOUNTS),
      } satisfies Item,
      reconnect: false,
    };
  } catch (error) {
    return {
      item: failedItem(itemId, previous, name),
      reconnect: error instanceof PluggyError && error.code === "credentials",
    };
  }
}

export async function refreshPluggyInternational(): Promise<Mutation> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations(NAMESPACE);
  if (!user) return { ok: false, error: t("unavailable") };
  try {
    const settings = await prisma.pluggySettings.findUnique({
      where: { userId: user.id },
      select: { clientId: true, clientSecretEncrypted: true, itemIds: true },
    });
    const itemIds = activeItems(settings?.itemIds ?? []);
    if (!settings || !itemIds.length) return { ok: false, error: t("unavailable") };

    const scope = {
      userId: user.id,
      clientId: settings.clientId,
      clientSecretEncrypted: settings.clientSecretEncrypted,
      itemIds: { equals: settings.itemIds },
    };
    const claimedAt = new Date();
    const [claim] = await prisma.pluggySettings.updateManyAndReturn({
      where: {
        ...scope,
        OR: [
          { internationalCheckedAt: null },
          { internationalCheckedAt: { lte: new Date(claimedAt.getTime() - WAIT_MS) } },
        ],
      },
      data: { internationalCheckedAt: claimedAt },
      select: { internationalSnapshot: true },
    });
    if (!claim) return { ok: false, error: t("busy") };
    const previous = readSnapshot(claim.internationalSnapshot, settings.clientId, itemIds);
    const byItem = new Map(previous?.items.map((item) => [item.itemId, item]));

    let apiKey: string | null = null;
    let reconnect = false;
    try {
      apiKey = await pluggyApiKey(settings.clientId, decryptSecret(settings.clientSecretEncrypted));
    } catch (error) {
      reconnect = error instanceof PluggyError && error.code === "credentials";
    }

    const from = startDay();
    const results: Awaited<ReturnType<typeof collect>>[] = [];
    for (let index = 0; index < itemIds.length; index += CONCURRENCY) {
      const completed = await Promise.all(
        itemIds
          .slice(index, index + CONCURRENCY)
          .map((itemId) =>
            apiKey
              ? collect(apiKey, itemId, from, byItem.get(itemId))
              : { item: failedItem(itemId, byItem.get(itemId)), reconnect },
          ),
      );
      results.push(...completed);
    }
    const snapshot: Snapshot = {
      version: 1,
      clientId: settings.clientId,
      checkedAt: new Date().toISOString(),
      items: results.map(({ item }) => item),
    };
    const updated = await prisma.pluggySettings.updateMany({
      where: { ...scope, internationalCheckedAt: claimedAt },
      data: { internationalSnapshot: snapshot },
    });
    if (!updated.count) return { ok: false, error: t("changed") };
    refreshPath();
    if (results.every(({ reconnect }) => reconnect)) return { ok: false, error: t("reconnect") };
    if (results.every(({ item }) => item.status === "failed")) return { ok: false, error: t("refresh") };
    return { ok: true };
  } catch {
    return { ok: false, error: t("refresh") };
  }
}

function prismaCode(error: unknown) {
  return error && typeof error === "object" && "code" in error ? error.code : null;
}

async function serializable<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(operation, { isolationLevel: "Serializable" });
    } catch (error) {
      if (attempt >= 2 || prismaCode(error) !== "P2034") throw error;
    }
  }
}

export async function savePluggyInternationalRate(input: {
  currency: string;
  rate: number | null;
  quotedOn?: string;
  expectedUpdatedAt?: string | null;
}): Promise<Mutation> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations(NAMESPACE);
  if (!user) return { ok: false, error: t("unavailable") };
  if (!validCurrency(input?.currency)) return { ok: false, error: t("rate") };
  const { currency, rate, quotedOn, expectedUpdatedAt = null } = input;
  const userId = user.id;
  if (expectedUpdatedAt !== null && timestamp(expectedUpdatedAt, Number.MAX_SAFE_INTEGER) !== expectedUpdatedAt)
    return { ok: false, error: t("rate") };
  const expected = expectedUpdatedAt === null ? null : new Date(expectedUpdatedAt);
  const normalized = rate === null ? null : rateDecimal(rate);
  if (rate !== null && (normalized === null || !civilDay(quotedOn, pluggyToday())))
    return { ok: false, error: t("rate") };
  try {
    const failure = await serializable<"changed" | "unavailable" | null>(async (tx) => {
      const current = await tx.pluggyInternationalRate.findUnique({
        where: { userId_currency: { userId, currency } },
        select: { updatedAt: true },
      });
      if (rate === null && !current) return null;
      if ((current?.updatedAt.toISOString() ?? null) !== expectedUpdatedAt) return "changed";
      if (rate === null && expected) {
        const removed = await tx.pluggyInternationalRate.deleteMany({
          where: { userId, currency, updatedAt: expected },
        });
        return removed.count ? null : "changed";
      }
      if (!normalized || !quotedOn) return "unavailable";
      const updatedAt = new Date(Math.max(Date.now(), expected ? expected.getTime() + 1 : 0));
      const fields = { rate: normalized, quotedOn: parseDay(quotedOn), updatedAt };
      if (expected) {
        const updated = await tx.pluggyInternationalRate.updateMany({
          where: { userId, currency, updatedAt: expected },
          data: fields,
        });
        return updated.count ? null : "changed";
      }
      const settings = await tx.pluggySettings.findUnique({
        where: { userId },
        select: { clientId: true, itemIds: true, internationalSnapshot: true },
      });
      if (!settings) return "unavailable";
      const snapshot = readSnapshot(settings.internationalSnapshot, settings.clientId, settings.itemIds);
      if (!snapshot?.items.some(({ accounts }) => accounts.some((account) => account.currency === currency)))
        return "unavailable";
      await tx.pluggyInternationalRate.create({ data: { userId, currency, ...fields } });
      return null;
    });
    if (failure) return { ok: false, error: t(failure) };
    refreshPath();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: t(prismaCode(error) === "P2002" ? "changed" : "save") };
  }
}
