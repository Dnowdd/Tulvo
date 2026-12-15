"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { decryptSecret } from "@/lib/ai/crypto";
import type { Prisma } from "@/lib/generated/prisma/client";
import { PluggyError, pluggyApiKey, pluggyItem } from "@/lib/pluggy/client";
import { PLUGGY_MAX_ITEMS, UUID_PATTERN } from "@/lib/pluggy/config";
import { pluggyAllowedUser } from "@/lib/pluggy/connection";
import { fetchPluggyLoans, readPluggyLoan, type PluggyLoan } from "@/lib/pluggy/loans";
import { pluggySyncIssue } from "@/lib/pluggy/sync-status";
import { prisma } from "@/lib/prisma";

const NAMESPACE = "pluggyLoans.errors";
const WAIT_MS = 60_000;
const FRESH_MS = 24 * 60 * 60_000;
const MAX_LOANS = 300;
const CONCURRENCY = 2;

type ErrorKey = "unavailable" | "load" | "refresh" | "reconnect" | "busy" | "save" | "linkedElsewhere" | "changed";
type Failure = { ok: false; error: string };
type Mutation = { ok: true } | Failure;
type Loan = PluggyLoan & { observedAt: string };
type Item = {
  itemId: string;
  name: string | null;
  status: "ready" | "partial" | "failed";
  collectedAt: string | null;
  loans: Loan[];
};
type Snapshot = { version: 1; clientId: string; checkedAt: string; items: Item[] };

export type PluggyLoansData = {
  configured: boolean;
  checkedAt: string | null;
  items: (Omit<Item, "loans"> & { loans: (Loan & { canLink: boolean })[] })[];
  links: {
    debtId: string;
    loanId: string;
    itemId: string;
    version: string;
    status: "current" | "stale" | "disconnected";
    loan: PluggyLoan | null;
    lastObservedAt: string | null;
  }[];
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
  return [...new Set(itemIds.filter((id) => UUID_PATTERN.test(id)))].slice(0, PLUGGY_MAX_ITEMS);
}

function readSnapshot(value: unknown, clientId: string, itemIds: readonly string[], now = Date.now()): Snapshot | null {
  const stored = record(value);
  const checkedAt = timestamp(stored?.checkedAt, now);
  if (!stored || stored.version !== 1 || stored.clientId !== clientId || !checkedAt || !Array.isArray(stored.items))
    return null;

  const remaining = new Set(activeItems(itemIds));
  const items = stored.items.slice(0, PLUGGY_MAX_ITEMS).flatMap<Item>((value) => {
    const selected = record(value);
    if (!selected || typeof selected.itemId !== "string" || !remaining.delete(selected.itemId)) return [];
    if (selected.status !== "ready" && selected.status !== "partial" && selected.status !== "failed") return [];
    const itemId = selected.itemId;
    const collectedAt = timestamp(selected.collectedAt, now);
    const unique = new Map<string, Loan>();
    const conflicts = new Set<string>();
    const raw = Array.isArray(selected.loans) ? selected.loans : [];
    let incomplete = raw.length > MAX_LOANS;
    for (const entry of raw.slice(0, MAX_LOANS)) {
      const loan = readPluggyLoan(entry, itemId);
      const observedAt = timestamp(record(entry)?.observedAt, now);
      if (!loan || !observedAt || !collectedAt || observedAt > collectedAt) {
        incomplete = true;
        continue;
      }
      if (unique.has(loan.id)) conflicts.add(loan.id);
      else unique.set(loan.id, { ...loan, observedAt });
    }

    return [
      {
        itemId,
        name: institutionName(selected.name),
        status:
          selected.status === "ready" && (!collectedAt || incomplete || conflicts.size) ? "partial" : selected.status,
        collectedAt,
        loans: [...unique.values()].filter(({ id }) => !conflicts.has(id)),
      },
    ];
  });
  return { version: 1, clientId, checkedAt, items };
}

function freshLoan(item: Item, loan: Loan, now: number) {
  return (
    item.status !== "failed" && loan.observedAt === item.collectedAt && now - Date.parse(loan.observedAt) <= FRESH_MS
  );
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

function invalidId(value: unknown, max = 100) {
  return typeof value !== "string" || !value.length || value.length > max || !/^[\w:-]+$/.test(value);
}

function linkVersion(link: { debtId: string; clientId: string; itemId: string; loanId: string }) {
  return createHash("sha256")
    .update(JSON.stringify([link.debtId, link.clientId, link.itemId, link.loanId]))
    .digest("hex");
}

function revalidateLoans() {
  revalidatePath("/dividas");
  revalidatePath("/open-finance/loans");
}

export async function loadPluggyLoans(): Promise<{ ok: true; data: PluggyLoansData } | Failure> {
  const user = await pluggyAllowedUser();
  const empty = { configured: false, checkedAt: null, items: [], links: [] };
  if (!user) return { ok: true, data: empty };
  try {
    const settings = await prisma.pluggySettings.findUnique({
      where: { userId: user.id },
      select: {
        clientId: true,
        itemIds: true,
        loansSnapshot: true,
        loanLinks: {
          where: { userId: user.id, debt: { userId: user.id } },
          select: {
            debtId: true,
            clientId: true,
            itemId: true,
            loanId: true,
            loanSnapshot: true,
            lastObservedAt: true,
          },
        },
      },
    });
    if (!settings) return { ok: true, data: empty };
    const now = Date.now();
    const itemIds = activeItems(settings.itemIds);
    const snapshot = readSnapshot(settings.loansSnapshot, settings.clientId, itemIds, now);
    const items = snapshot?.items ?? [];
    const byItem = new Map(items.map((item) => [item.itemId, item]));
    const links = settings.loanLinks.map((link): PluggyLoansData["links"][number] => {
      const connected = link.clientId === settings.clientId && itemIds.includes(link.itemId);
      const item = connected ? byItem.get(link.itemId) : undefined;
      const current = item?.loans.find(({ id }) => id === link.loanId);
      const isCurrent = item && current && freshLoan(item, current, now);
      const stored = readPluggyLoan(link.loanSnapshot, link.itemId);
      const loan = isCurrent ? current : (stored ?? current);
      return {
        debtId: link.debtId,
        loanId: link.loanId,
        itemId: link.itemId,
        version: linkVersion(link),
        status: !connected ? "disconnected" : isCurrent ? "current" : "stale",
        loan: loan?.id === link.loanId ? loan : null,
        lastObservedAt: isCurrent ? current.observedAt : (link.lastObservedAt?.toISOString() ?? null),
      };
    });
    return {
      ok: true,
      data: {
        configured: itemIds.length > 0,
        checkedAt: snapshot?.checkedAt ?? null,
        items: items.map((item) => ({
          ...item,
          loans: item.loans.map((loan) => ({ ...loan, canLink: freshLoan(item, loan, now) })),
        })),
        links,
      },
    };
  } catch {
    const t = await getTranslations(NAMESPACE);
    return { ok: false, error: t("load") };
  }
}

function failedItem(itemId: string, previous?: Item, fallbackName: string | null = null): Item {
  return {
    itemId,
    name: fallbackName ?? previous?.name ?? null,
    status: "failed",
    collectedAt: previous?.collectedAt ?? null,
    loans: previous?.loans ?? [],
  };
}

function reportedItemName(item: unknown) {
  const connector = record(record(item)?.connector);
  return institutionName(connector?.name);
}

function losesLoanDetails(previous: PluggyLoan, candidate: PluggyLoan) {
  const fields = ["outstandingCents", "contractAmountCents", "firstDueDay", "finalDueDay"] as const;
  const installments = ["total", "paid", "due", "pastDue"] as const;
  return (
    fields.some((key) => previous[key] != null && candidate[key] == null) ||
    installments.some((key) => previous.installments[key] != null && candidate.installments[key] == null) ||
    previous.irregularPayments.length > candidate.irregularPayments.length ||
    previous.payments.length > candidate.payments.length
  );
}

async function collectLoans(apiKey: string, itemId: string, previous: Item | undefined, fallback: string | null) {
  let name = previous?.name ?? fallback;
  try {
    const item = await pluggyItem(apiKey, itemId);
    const supplied = reportedItemName(item);
    name = supplied?.toLowerCase() === "meu pluggy" ? (fallback ?? name ?? supplied) : (supplied ?? name);
    const issue = pluggySyncIssue(item);
    if (issue) return { item: failedItem(itemId, previous, name), needsReconnect: issue === "reconnect" };

    const result = await fetchPluggyLoans(apiKey, itemId);
    const collectedAt = new Date().toISOString();
    const partial = result.partial || result.loans.length > MAX_LOANS;
    const priorLoans = new Map(partial ? previous?.loans.map((loan) => [loan.id, loan]) : undefined);
    const reported = result.loans.slice(0, MAX_LOANS).map((loan) => {
      const prior = priorLoans.get(loan.id);
      priorLoans.delete(loan.id);
      return prior && losesLoanDetails(prior, loan) ? prior : { ...loan, observedAt: collectedAt };
    });
    return {
      item: {
        itemId,
        name,
        status: partial ? "partial" : "ready",
        collectedAt,
        loans: [...reported, ...priorLoans.values()].slice(0, MAX_LOANS),
      } satisfies Item,
      needsReconnect: false,
    };
  } catch (error) {
    return {
      item: failedItem(itemId, previous, name),
      needsReconnect: error instanceof PluggyError && error.code === "credentials",
    };
  }
}

export async function refreshPluggyLoans(): Promise<Mutation> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations(NAMESPACE);
  const failure = (key: ErrorKey): Failure => ({ ok: false, error: t(key) });
  if (!user) return failure("unavailable");

  try {
    const settings = await prisma.pluggySettings.findUnique({
      where: { userId: user.id },
      select: {
        clientId: true,
        clientSecretEncrypted: true,
        itemIds: true,
        links: {
          where: { userId: user.id, bankAccount: { userId: user.id, archivedAt: null } },
          orderBy: { createdAt: "asc" },
          select: { itemId: true, bankAccount: { select: { bank: true } } },
        },
      },
    });
    const itemIds = activeItems(settings?.itemIds ?? []);
    if (!settings || !itemIds.length) return failure("unavailable");
    const fallback = new Map(
      settings.links.map(({ itemId, bankAccount }) => [itemId, institutionName(bankAccount?.bank)]),
    );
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
        OR: [{ loansCheckedAt: null }, { loansCheckedAt: { lte: new Date(claimedAt.getTime() - WAIT_MS) } }],
      },
      data: { loansCheckedAt: claimedAt },
      select: { loansSnapshot: true },
    });
    if (!claim) return failure("busy");
    const previous = readSnapshot(claim.loansSnapshot, settings.clientId, itemIds);
    const byItem = new Map((previous?.items ?? []).map((item) => [item.itemId, item]));
    const publishScope = { ...scope, loansCheckedAt: claimedAt };

    let keyError: ErrorKey | null = null;
    let apiKey: string | null = null;
    try {
      apiKey = await pluggyApiKey(settings.clientId, decryptSecret(settings.clientSecretEncrypted));
    } catch (error) {
      keyError = error instanceof PluggyError && error.code === "credentials" ? "reconnect" : "refresh";
    }

    const results: Awaited<ReturnType<typeof collectLoans>>[] = [];
    for (let index = 0; index < itemIds.length; index += CONCURRENCY) {
      const collected = await Promise.all(
        itemIds.slice(index, index + CONCURRENCY).map((itemId) =>
          apiKey
            ? collectLoans(apiKey, itemId, byItem.get(itemId), fallback.get(itemId) ?? null)
            : {
                item: failedItem(itemId, byItem.get(itemId), fallback.get(itemId) ?? null),
                needsReconnect: keyError === "reconnect",
              },
        ),
      );
      results.push(...collected);
    }
    const checkedAt = new Date().toISOString();
    const snapshot: Snapshot = {
      version: 1,
      clientId: settings.clientId,
      checkedAt,
      items: results.map(({ item }) => item),
    };
    const saved = await serializable(async (tx) => {
      const write = await tx.pluggySettings.updateMany({ where: publishScope, data: { loansSnapshot: snapshot } });
      if (!write.count) return false;
      const observed = snapshot.items.flatMap(({ loans, collectedAt, status }) =>
        status === "failed" ? [] : loans.filter(({ observedAt }) => observedAt === collectedAt),
      );
      const byLoan = new Map(observed.map((loan) => [loan.id, loan]));
      if (byLoan.size === 0) return true;
      const links = await tx.pluggyLoanLink.findMany({
        where: { userId: user.id, clientId: settings.clientId, loanId: { in: [...byLoan.keys()] } },
        select: { debtId: true, itemId: true, loanId: true },
      });
      for (const link of links) {
        const loan = byLoan.get(link.loanId);
        if (!loan || loan.itemId !== link.itemId) continue;
        await tx.pluggyLoanLink.updateMany({
          where: { ...link, userId: user.id, clientId: settings.clientId },
          data: { loanSnapshot: loan, lastObservedAt: new Date(loan.observedAt) },
        });
      }
      return true;
    });
    if (!saved) return failure("changed");
    revalidateLoans();
    if (keyError) return failure(keyError);
    if (results.every(({ needsReconnect }) => needsReconnect)) return failure("reconnect");
    if (results.every(({ item }) => item.status === "failed")) return failure("refresh");
    return { ok: true };
  } catch {
    return failure("refresh");
  }
}

export async function updatePluggyLoanLink(
  input: { debtId: string; loanId: string } | { debtId: string; loanId: null; version: string },
): Promise<Mutation> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations(NAMESPACE);
  if (
    !user ||
    invalidId(input?.debtId) ||
    (input.loanId === null
      ? typeof input.version !== "string" || !/^[a-f0-9]{64}$/.test(input.version)
      : invalidId(input.loanId, 255))
  )
    return { ok: false, error: t("unavailable") };

  const { debtId, loanId } = input;
  try {
    const failure = await serializable<ErrorKey | null>(async (tx) => {
      const debt = await tx.debt.findFirst({
        where: { id: debtId, userId: user.id },
        select: { kind: true, settledAt: true },
      });
      if (!debt) return "unavailable";
      const existing = await tx.pluggyLoanLink.findUnique({
        where: { debtId_userId: { debtId, userId: user.id } },
        select: { clientId: true, itemId: true, loanId: true },
      });
      if (loanId === null) {
        if (!existing) return null;
        if (input.version !== linkVersion({ debtId, ...existing })) return "changed";
        await tx.pluggyLoanLink.deleteMany({ where: { debtId, userId: user.id, ...existing } });
        return null;
      }
      if (debt.kind !== "A_PAGAR" || debt.settledAt) return "unavailable";

      const settings = await tx.pluggySettings.findUnique({
        where: { userId: user.id },
        select: { clientId: true, itemIds: true, loansSnapshot: true },
      });
      if (!settings) return "unavailable";
      const now = Date.now();
      const snapshot = readSnapshot(settings.loansSnapshot, settings.clientId, settings.itemIds, now);
      const item = snapshot?.items.find(({ loans }) => loans.some(({ id }) => id === loanId));
      const loan = item?.loans.find(({ id }) => id === loanId);
      if (!item || !loan || !freshLoan(item, loan, now)) return "unavailable";
      if (existing)
        return existing.clientId === settings.clientId && existing.itemId === item.itemId && existing.loanId === loanId
          ? null
          : "changed";
      const scope = { userId: user.id, clientId: settings.clientId, itemId: item.itemId, loanId };
      const reserved = await tx.pluggyLoanLink.findFirst({
        where: { ...scope, debtId: { not: debtId } },
        select: { debtId: true },
      });
      if (reserved) return "linkedElsewhere";
      await tx.pluggyLoanLink.create({
        data: { debtId, ...scope, loanSnapshot: loan, lastObservedAt: new Date(loan.observedAt) },
      });
      return null;
    });
    if (failure) return { ok: false, error: t(failure) };
    revalidateLoans();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: t(prismaCode(error) === "P2002" ? "linkedElsewhere" : "save") };
  }
}
