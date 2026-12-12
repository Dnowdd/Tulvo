"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { isoDay, parseDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { loadMerchantCandidates } from "@/lib/merchants/data";
import { guessMerchant } from "@/lib/merchants/match";
import { PluggyError, pluggyItem, pluggyTransactions } from "@/lib/pluggy/client";
import { PLUGGY_MAX_DAYS } from "@/lib/pluggy/config";
import {
  getPluggyConnection,
  getPluggySources,
  pluggyAllowedUser,
  pluggyFailure,
  pluggyOff,
} from "@/lib/pluggy/connection";
import { pluggyToday } from "@/lib/pluggy/statement";
import { parsePluggyBankRows, syncBankLedger } from "@/lib/pluggy/sync-bank";
import { cardReviewEntry, cardReviewVersion, getCardReviewCandidates, isCardReviewMatch } from "@/lib/pluggy/sync-card";
import {
  bankReviewCsv,
  cardReviewRows,
  hasInitialBankReview,
  readReview,
  refreshCardReview,
  type PluggyCardDecision,
  type PluggyCardReviewEntry,
  type PluggySyncSummary,
} from "@/lib/pluggy/sync-review";
import { prisma } from "@/lib/prisma";
import { MAX_STATEMENT_ROWS } from "@/lib/statement-import-types";

const DAY = 86_400_000;
const AUTO_INTERVAL = 3 * 60 * 60 * 1000;
const MANUAL_INTERVAL = 30 * 1000;
const BANK_OVERLAP_DAYS = 7;
const CARD_OVERLAP_DAYS = 45;
const AUTO_CONCURRENCY = 4;

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
type SyncUser = NonNullable<Awaited<ReturnType<typeof pluggyAllowedUser>>>;
type SyncLink = Prisma.PluggyLinkGetPayload<Record<string, never>>;
type Connection = Awaited<ReturnType<typeof getPluggyConnection>>;
type SyncErrorKey =
  | "unavailable"
  | "reconnect"
  | "busy"
  | "failed"
  | "tooManyRows"
  | "nothingToReview"
  | "reviewChanged"
  | "invalidDecision";

class SyncError extends Error {
  constructor(readonly key: SyncErrorKey) {
    super(key);
  }
}

function validId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id.length <= 255;
}

async function syncFailure(error: unknown) {
  const t = await getTranslations("pluggySync");
  const fallback = t(error instanceof SyncError ? error.key : "failed");
  return pluggyFailure(error, fallback);
}

function linkFilter(userId: string, id?: string): Prisma.PluggyLinkWhereInput {
  return {
    id,
    userId,
    OR: [{ bankAccount: { is: { userId, archivedAt: null } } }, { creditCard: { is: { userId, archivedAt: null } } }],
  };
}

function dueFilter(cutoff: Date): Prisma.PluggyLinkWhereInput {
  return { OR: [{ lastAttemptAt: null }, { lastAttemptAt: { lte: cutoff } }] };
}

async function serializable<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(fn, { isolationLevel: "Serializable", timeout: 15_000 });
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? error.code : null;
      if (attempt === 2 || (code !== "P2034" && code !== "P2002")) throw error;
    }
  }
}

function dateWindow(link: SyncLink, now: Date) {
  const lastDay = pluggyToday(now);
  const today = parseDay(lastDay).getTime();
  const overlapDays = link.creditCardId ? CARD_OVERLAP_DAYS : BANK_OVERLAP_DAYS;
  const anchor = link.providerUpdatedAt ?? link.lastSyncedAt;
  const lastSyncDay = anchor && pluggyToday(anchor);
  const previous = lastSyncDay ? parseDay(lastSyncDay).getTime() - overlapDays * DAY : 0;
  const firstDay = isoDay(new Date(Math.max(link.importFrom.getTime(), today - PLUGGY_MAX_DAYS * DAY, previous)));
  return { firstDay, lastDay };
}

async function bankDataState(apiKey: string, itemId: string) {
  const item = await pluggyItem(apiKey, itemId).catch((error: unknown) => {
    if (error instanceof PluggyError && (error.status === 403 || error.status === 404)) return null;
    throw error;
  });
  if (item?.status === "LOGIN_ERROR" || item?.status === "WAITING_USER_INPUT") throw new SyncError("reconnect");
  const lastUpdatedAt = item?.lastUpdatedAt ? new Date(item.lastUpdatedAt) : null;
  return {
    providerUpdatedAt:
      lastUpdatedAt && !Number.isNaN(lastUpdatedAt.getTime()) && lastUpdatedAt.getTime() <= Date.now()
        ? lastUpdatedAt
        : undefined,
    complete: item?.status === "UPDATED" && item.executionStatus !== "PARTIAL_SUCCESS",
  };
}

async function syncLink(
  user: SyncUser,
  link: SyncLink,
  auto: boolean,
  connection: () => Promise<Connection>,
): Promise<(PluggySyncSummary & { blocked: boolean }) | null> {
  const initialReview = hasInitialBankReview(link.pendingReview);
  if (initialReview) {
    if (auto) return null;
    const pending = readReview(link.pendingReview, "bank");
    if (pending.length) return { added: 0, review: pending.length, blocked: false };
  }

  const attemptAt = new Date();
  const window = auto ? AUTO_INTERVAL : MANUAL_INTERVAL;
  const scope = linkFilter(user.id, link.id);
  const claim = await prisma.pluggyLink.updateMany({
    where: { AND: [scope, dueFilter(new Date(attemptAt.getTime() - window))], ...(auto ? { autoSync: true } : {}) },
    data: { lastAttemptAt: attemptAt },
  });
  if (!claim.count) {
    if (!auto) throw new SyncError("busy");
    return null;
  }

  try {
    const conn = await connection();
    if (!conn?.itemIds.includes(link.itemId)) throw new SyncError("unavailable");
    const { firstDay, lastDay } = dateWindow(link, attemptAt);
    const [bank, sources] = await Promise.all([
      bankDataState(conn.apiKey, link.itemId),
      getPluggySources({ apiKey: conn.apiKey, itemIds: [link.itemId] }),
    ]);
    if (
      !sources.some(
        (source) =>
          source.id === link.providerAccountId &&
          source.itemId === link.itemId &&
          source.currencyCode === "BRL" &&
          (link.bankAccountId ? source.type === "BANK" : source.type === "CREDIT" && source.subtype === "CREDIT_CARD"),
      )
    ) {
      throw new SyncError("unavailable");
    }
    const transactions =
      firstDay <= lastDay ? await pluggyTransactions(conn.apiKey, link.providerAccountId, firstDay, lastDay) : [];
    const bankRows = link.bankAccountId ? parsePluggyBankRows(transactions, firstDay, lastDay) : [];
    const cardRows = link.creditCardId ? cardReviewRows(transactions, firstDay, lastDay) : [];
    const merchants = bankRows.length ? await loadMerchantCandidates(user.id) : [];

    return await serializable(async (tx) => {
      const current = await tx.pluggyLink.findFirst({
        where: {
          ...scope,
          lastAttemptAt: attemptAt,
          settings: { clientId: conn.clientId, itemIds: { has: link.itemId } },
        },
      });
      if (!current) throw new SyncError("unavailable");
      const stageOnly = hasInitialBankReview(current.pendingReview);
      if (auto && (!current.autoSync || stageOnly)) return null;
      if (initialReview !== stageOnly) throw new SyncError("reviewChanged");

      let summary: PluggySyncSummary;
      let pendingReview: Prisma.InputJsonObject;
      let blocked = false;
      if (current.bankAccountId) {
        const result = await syncBankLedger(tx, {
          accountId: current.bankAccountId,
          user,
          rows: bankRows,
          previousReview: current.pendingReview,
          transactions,
          merchants,
          stageOnly,
        });
        summary = { added: result.added, review: result.rows.length };
        pendingReview = {
          kind: "bank",
          rows: result.rows.map((row) => ({ ...row })),
          ...(stageOnly && (result.rows.length || result.blocked) ? { initial: true } : {}),
        };
        blocked = result.blocked;
      } else if (current.creditCardId) {
        const previous = readReview(current.pendingReview, "card");
        const ids = [...new Set([...previous, ...cardRows].map(({ externalId }) => externalId))];
        const identity = await tx.pluggyCardTransaction.findMany({
          where: { creditCardId: current.creditCardId, externalId: { in: ids } },
          select: { externalId: true },
        });
        const rows = refreshCardReview(
          previous,
          cardRows,
          new Set(identity.map(({ externalId }) => externalId)),
          bank.complete ? { firstDay, lastDay } : null,
        );
        blocked = rows.length > MAX_STATEMENT_ROWS;
        if (blocked && !previous.length) throw new SyncError("tooManyRows");
        const pending = blocked ? previous : rows;
        summary = { added: 0, review: pending.length };
        pendingReview = { kind: "card", rows: pending.map((row) => ({ ...row })) };
      } else {
        throw new SyncError("unavailable");
      }

      await tx.pluggyLink.update({
        where: { id: current.id, lastAttemptAt: attemptAt },
        data: {
          lastSyncedAt: blocked ? undefined : attemptAt,
          providerUpdatedAt: blocked ? undefined : bank.providerUpdatedAt,
          pendingReview,
          lastResult: { ...summary },
          lastError: blocked ? (await getTranslations("pluggySync"))("tooManyRows") : null,
        },
      });
      return { ...summary, blocked };
    });
  } catch (error) {
    const failure = await syncFailure(error);
    await prisma.pluggyLink.updateMany({
      where: { userId: user.id, id: link.id, lastAttemptAt: attemptAt },
      data: { lastError: failure.error },
    });
    throw error;
  }
}

async function syncManual(id: string, initialOnly: boolean): Promise<Result<PluggySyncSummary>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  try {
    if (!validId(id)) throw new SyncError("unavailable");
    const link = await prisma.pluggyLink.findFirst({ where: linkFilter(user.id, id) });
    if (!link || (initialOnly && !link.bankAccountId)) throw new SyncError("unavailable");
    if (initialOnly && !hasInitialBankReview(link.pendingReview)) {
      return { ok: true, data: { added: 0, review: readReview(link.pendingReview, "bank").length } };
    }
    const result = await syncLink(user, link, false, () => getPluggyConnection(user.id));
    if (!result) throw new SyncError("busy");
    if (result.blocked) throw new SyncError("tooManyRows");
    return { ok: true, data: { added: result.added, review: result.review } };
  } catch (error) {
    return syncFailure(error);
  } finally {
    revalidatePath("/", "layout");
  }
}

export async function syncPluggyLink(id: string): Promise<Result<PluggySyncSummary>> {
  return syncManual(id, false);
}

export async function stagePluggyLinkHistory(id: string): Promise<Result<PluggySyncSummary>> {
  return syncManual(id, true);
}

export async function syncDuePluggyLinks(): Promise<Result<PluggySyncSummary>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  try {
    const cutoff = new Date(Date.now() - AUTO_INTERVAL);
    const candidates = await prisma.pluggyLink.findMany({
      where: { autoSync: true, AND: [linkFilter(user.id), dueFilter(cutoff)] },
      orderBy: [{ lastAttemptAt: { sort: "asc", nulls: "first" } }, { id: "asc" }],
    });
    const links = candidates.filter(({ pendingReview }) => !hasInitialBankReview(pendingReview));
    let connection: Promise<Connection> | undefined;
    const getConnection = () => (connection ??= getPluggyConnection(user.id));
    const summary = { added: 0, review: 0 };
    let failure: { error: unknown } | null = null;

    for (let start = 0; start < links.length; start += AUTO_CONCURRENCY) {
      const batch = await Promise.allSettled(
        links.slice(start, start + AUTO_CONCURRENCY).map((link) => syncLink(user, link, true, getConnection)),
      );
      for (const result of batch) {
        if (result.status === "rejected") failure ??= { error: result.reason };
        else if (result.value) {
          summary.added += result.value.added;
          summary.review += result.value.review;
        }
      }
    }

    if (links.length) revalidatePath("/", "layout");
    if (failure && !summary.added && !summary.review) return syncFailure(failure.error);
    return { ok: true, data: summary };
  } catch (error) {
    return syncFailure(error);
  }
}

export async function loadPluggyBankReview(
  id: string,
): Promise<Result<{ csv: string; count: number; accountId: string }>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  try {
    if (!validId(id)) throw new SyncError("unavailable");
    const link = await prisma.pluggyLink.findFirst({ where: linkFilter(user.id, id) });
    if (!link?.bankAccountId) throw new SyncError("unavailable");
    const pending = readReview(link.pendingReview, "bank");
    if (!pending.length) throw new SyncError("nothingToReview");
    return { ok: true, data: { csv: bankReviewCsv(pending), count: pending.length, accountId: link.bankAccountId } };
  } catch (error) {
    return syncFailure(error);
  }
}

export async function loadPluggyCardReview(id: string): Promise<Result<{ rows: PluggyCardReviewEntry[] }>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  try {
    if (!validId(id)) throw new SyncError("unavailable");
    const link = await prisma.pluggyLink.findFirst({ where: linkFilter(user.id, id) });
    if (!link?.creditCardId) throw new SyncError("unavailable");
    const rows = readReview(link.pendingReview, "card");
    const candidates = await getCardReviewCandidates(prisma, user.id, link.creditCardId, rows);
    return { ok: true, data: { rows: rows.map((row) => cardReviewEntry(row, candidates)) } };
  } catch (error) {
    return syncFailure(error);
  }
}

export async function savePluggyCardReview(
  id: string,
  decisions: PluggyCardDecision[],
): Promise<Result<PluggySyncSummary>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  try {
    if (!validId(id) || !Array.isArray(decisions) || !decisions.length || decisions.length > MAX_STATEMENT_ROWS) {
      throw new SyncError("invalidDecision");
    }
    const allIds = new Set<string>();
    const expenseIds = new Set<string>();
    for (const decision of decisions) {
      if (
        !decision ||
        !validId(decision.externalId) ||
        typeof decision.version !== "string" ||
        decision.version.length !== 43 ||
        allIds.has(decision.externalId) ||
        (decision.action !== "import" && decision.action !== "match" && decision.action !== "skip") ||
        (decision.action === "match" && (!validId(decision.expenseId) || expenseIds.has(decision.expenseId)))
      ) {
        throw new SyncError("invalidDecision");
      }
      allIds.add(decision.externalId);
      if (decision.action === "match" && decision.expenseId) expenseIds.add(decision.expenseId);
    }

    const merchants = decisions.some(({ action }) => action === "import") ? await loadMerchantCandidates(user.id) : [];
    const summary = await serializable(async (tx) => {
      const link = await tx.pluggyLink.findFirst({ where: linkFilter(user.id, id) });
      const cardId = link?.creditCardId;
      if (!link || !cardId) throw new SyncError("unavailable");

      const rows = readReview(link.pendingReview, "card");
      const byId = new Map(rows.map((row) => [row.externalId, row]));
      const existing = await tx.cardExpense.findMany({
        where: { id: { in: [...expenseIds] }, userId: user.id, cardId },
        select: {
          id: true,
          description: true,
          date: true,
          amount: true,
          pluggyTransaction: { select: { externalId: true } },
        },
      });
      const expenses = new Map(existing.map((entry) => [entry.id, entry]));
      let added = 0;
      for (const decision of decisions) {
        const row = byId.get(decision.externalId);
        if (!row || cardReviewVersion(row) !== decision.version) throw new SyncError("reviewChanged");

        let cardExpenseId: string | null = null;
        if (decision.action === "match") {
          const expense = decision.expenseId && expenses.get(decision.expenseId);
          if (!expense || !isCardReviewMatch(row, expense)) throw new SyncError("reviewChanged");
          cardExpenseId = expense.pluggyTransaction ? null : expense.id;
        } else if (decision.action === "import") {
          const expense = await tx.cardExpense.create({
            data: {
              userId: user.id,
              cardId,
              description: row.description,
              date: parseDay(row.date),
              amount: row.amountCents / 100,
              merchantId: guessMerchant(row.description, merchants)?.id ?? null,
            },
            select: { id: true },
          });
          cardExpenseId = expense.id;
          added++;
        }
        await tx.pluggyCardTransaction.create({
          data: { creditCardId: cardId, externalId: row.externalId, cardExpenseId },
        });
      }

      const remaining = rows.filter(({ externalId }) => !allIds.has(externalId));
      const result = { added, review: remaining.length };
      await tx.pluggyLink.update({
        where: { id: link.id },
        data: { pendingReview: { kind: "card", rows: remaining.map((row) => ({ ...row })) }, lastResult: result },
      });
      return result;
    });

    revalidatePath("/", "layout");
    return { ok: true, data: summary };
  } catch (error) {
    return syncFailure(error);
  }
}
