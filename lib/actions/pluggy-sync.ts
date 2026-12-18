"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { isoDay, parseDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { loadImportRules } from "@/lib/import-rules/data";
import { matchImportRules, type ImportRule } from "@/lib/import-rules/match";
import { loadMerchantCandidates } from "@/lib/merchants/data";
import { guessMerchant } from "@/lib/merchants/match";
import { latestBankBalance, providerBankBalance } from "@/lib/pluggy/bank-balance";
import { loadPluggyCardSnapshot } from "@/lib/pluggy/card-details";
import { PluggyError, pluggyTransactions } from "@/lib/pluggy/client";
import { PLUGGY_MAX_DAYS, UUID_PATTERN } from "@/lib/pluggy/config";
import { getPluggyConnection, pluggyAllowedUser, pluggyFailure, pluggyOff } from "@/lib/pluggy/connection";
import { pluggyHistoryDigest, pluggyHistoryRows } from "@/lib/pluggy/history-preview";
import { resolvePluggyImportMode } from "@/lib/pluggy/import-mode";
import { pluggyToday } from "@/lib/pluggy/statement";
import { parsePluggyBankRows, syncBankLedger } from "@/lib/pluggy/sync-bank";
import {
  cardIdentityFilter,
  cardNoticeVersion,
  cardReviewEntry,
  cardReviewVersion,
  cardSourceVersion,
  getCardReviewCandidates,
  isCardNoticeVersion,
  isCardReviewMatch,
  planCardSync,
  unmatchedCardReviewIds,
} from "@/lib/pluggy/sync-card";
import {
  historySourceName,
  storedHistoryEntries,
  successfulRunStatus,
  type PluggySyncStoredEntry,
  type PluggySyncTrigger,
} from "@/lib/pluggy/sync-history";
import { findPluggySyncSource, readSyncProvider } from "@/lib/pluggy/sync-provider";
import { requestedPluggySyncRange, type PluggySyncRange } from "@/lib/pluggy/sync-range";
import {
  bankReviewCsv,
  cardInitialReviewedThrough,
  cardPendingReview,
  cardReviewRows,
  hasInitialBankReview,
  readReview,
  type CardReviewRow,
  type PluggyCardDecision,
  type PluggyCardReviewEntry,
  type PluggySyncSummary,
} from "@/lib/pluggy/sync-review";
import { readPluggySyncStatus, type PluggySyncIssue } from "@/lib/pluggy/sync-status";
import { prisma } from "@/lib/prisma";
import { MAX_STATEMENT_ROWS } from "@/lib/statement-import-types";

const DAY = 86_400_000;
const AUTO_INTERVAL = 3 * 60 * 60 * 1000;
const MANUAL_INTERVAL = 30 * 1000;
const BANK_OVERLAP_DAYS = 7;
const CARD_OVERLAP_DAYS = 45;
const AUTO_CONCURRENCY = 4;
const CONNECTION_CONCURRENCY = 2;
const RETRY_RUN_STATUSES = ["failed", "partial", "blocked"];
const MAX_BATCH_RETRY_LINKS = 500;

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
type SyncUser = NonNullable<Awaited<ReturnType<typeof pluggyAllowedUser>>>;
type SyncLink = Prisma.PluggyLinkGetPayload<Record<string, never>>;
type Connection = Awaited<ReturnType<typeof getPluggyConnection>>;
type CardReviewWithRules = PluggyCardReviewEntry & {
  canImportInBatch: boolean;
  importDefaults?: { description?: string; merchant?: string; category?: string; tags?: string[] };
};
export type PluggyBatchLinkResult =
  | { id: string; status: "success" | "partial"; added: number; review: number; alreadyPresent: number }
  | { id: string; status: "failed"; error: string }
  | { id: string; status: "skipped"; error: string };

type PluggyBatchResult =
  | { ok: true; data: { links: PluggyBatchLinkResult[]; retryLinkIds: string[]; retryAt: string | null } }
  | { ok: false; error: string; retryable?: false };
type SyncErrorKey =
  | "unavailable"
  | "reconnect"
  | "busy"
  | "failed"
  | "tooManyRows"
  | "nothingToReview"
  | "reviewChanged"
  | "invalidDecision"
  | "consultOnly"
  | "modeChanged"
  | "initialHistoryRequired"
  | "historyPartial"
  | "historyChanged";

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

async function importCardPurchase(
  tx: Prisma.TransactionClient,
  userId: string,
  cardId: string,
  row: CardReviewRow,
  merchants: Awaited<ReturnType<typeof loadMerchantCandidates>>,
  rules: ImportRule[],
) {
  const defaults = cardRuleDefaults(row, rules);
  const expense = await tx.cardExpense.create({
    data: {
      userId,
      cardId,
      description: defaults.description ?? row.description,
      date: parseDay(row.date),
      amount: row.amountCents / 100,
      importOrigin: "pluggy",
      merchantId: defaults.merchantId ?? guessMerchant(row.description, merchants)?.id ?? null,
      categoryId: defaults.categoryId ?? null,
      ...(defaults.tagIds ? { tags: { connect: defaults.tagIds.map((id) => ({ id })) } } : {}),
    },
    select: { id: true },
  });
  return expense.id;
}

function cardRuleDefaults(row: CardReviewRow, rules: ImportRule[]) {
  return matchImportRules(rules, { scope: "card", kind: "DESPESA", description: row.description });
}

function dateWindow(link: SyncLink, now: Date) {
  const lastDay = pluggyToday(now);
  const today = parseDay(lastDay).getTime();
  const overlapDays = link.creditCardId ? CARD_OVERLAP_DAYS : BANK_OVERLAP_DAYS;
  const anchor = hasInitialBankReview(link.pendingReview) ? null : syncWindowAnchor(link);
  const lastSyncDay = anchor && pluggyToday(anchor);
  const previous = lastSyncDay ? parseDay(lastSyncDay).getTime() - overlapDays * DAY : 0;
  const firstDay = isoDay(new Date(Math.max(link.importFrom.getTime(), today - PLUGGY_MAX_DAYS * DAY, previous)));
  return { firstDay, lastDay };
}

function syncWindowAnchor(link: SyncLink) {
  const { windowAnchorAt } = readPluggySyncStatus(link.lastResult);
  if (windowAnchorAt === undefined) return link.providerUpdatedAt ?? link.lastSyncedAt;
  return windowAnchorAt === null ? null : new Date(windowAnchorAt);
}

type SyncOptions = {
  coverageRange?: PluggySyncRange;
  historyDigest?: string;
  readProvider?: typeof readSyncProvider;
  retryAttempt?: Date;
};

function awaitingInitialReview(link: SyncLink) {
  return link.bankAccountId
    ? hasInitialBankReview(link.pendingReview)
    : !cardInitialReviewedThrough(link.pendingReview);
}

async function syncLink(
  user: SyncUser,
  link: SyncLink,
  trigger: PluggySyncTrigger,
  connection: () => Promise<Connection>,
  { coverageRange, historyDigest, readProvider = readSyncProvider, retryAttempt }: SyncOptions = {},
): Promise<(PluggySyncSummary & { blocked: boolean; complete: boolean; existingReview?: true }) | null> {
  const auto = trigger === "automatic";
  const mode = resolvePluggyImportMode(link);
  const consultation = mode === "consult";
  if (coverageRange && consultation) throw new SyncError("consultOnly");
  if (coverageRange && awaitingInitialReview(link)) throw new SyncError("initialHistoryRequired");
  const initialReview = hasInitialBankReview(link.pendingReview);
  if (initialReview && !consultation && !coverageRange) {
    const pending = readReview(link.pendingReview, "bank");
    if (pending.length) {
      return auto ? null : { added: 0, review: pending.length, blocked: false, complete: false, existingReview: true };
    }
  }

  const attemptAt = new Date();
  const window = auto ? AUTO_INTERVAL : MANUAL_INTERVAL;
  const scope = { ...linkFilter(user.id, link.id), itemId: link.itemId, providerAccountId: link.providerAccountId };
  const modeScope = {
    importMode: link.importMode ?? null,
    ...(!link.importMode && link.creditCardId ? { autoImportCard: link.autoImportCard } : {}),
  };
  const today = pluggyToday(attemptAt);
  const { firstDay, lastDay } = consultation
    ? { firstDay: today, lastDay: today }
    : (coverageRange ?? dateWindow(link, attemptAt));
  const retryScope: Prisma.PluggyLinkWhereInput = retryAttempt
    ? {
        lastAttemptAt: retryAttempt,
        syncRuns: { some: { userId: user.id, startedAt: retryAttempt, status: { in: RETRY_RUN_STATUSES } } },
      }
    : {};
  const run = await prisma.$transaction(async (tx) => {
    const claim = await tx.pluggyLink.updateMany({
      where: {
        AND: [scope, dueFilter(new Date(attemptAt.getTime() - window)), retryScope],
        ...modeScope,
        ...(auto ? { autoSync: true } : {}),
      },
      data: { lastAttemptAt: attemptAt },
    });
    if (!claim.count) return null;
    return tx.pluggySyncRun.create({
      data: {
        userId: user.id,
        linkId: link.id,
        bankAccountId: link.bankAccountId,
        creditCardId: link.creditCardId,
        sourceName: historySourceName(link.name),
        sourceLast4: link.last4 && /^\d{4}$/.test(link.last4) ? link.last4 : null,
        trigger: consultation ? "consultation" : trigger,
        status: "running",
        startedAt: attemptAt,
        fromDay: parseDay(firstDay),
        toDay: parseDay(lastDay),
      },
      select: { id: true },
    });
  });
  if (!run) {
    if (!auto) throw new SyncError("busy");
    return null;
  }

  let issue: PluggySyncIssue | null = null;
  let providerUpdatedAt: Date | undefined;
  let bankBalance: ReturnType<typeof providerBankBalance> = null;
  try {
    const conn = await connection();
    if (!conn?.itemIds.includes(link.itemId)) throw new SyncError("unavailable");
    const [bank, sources] = await readProvider(conn.apiKey, link.itemId);
    if (bank.status === "rejected") throw bank.reason;
    issue = bank.value.issue;
    providerUpdatedAt = bank.value.providerUpdatedAt;
    if (issue === "reconnect") throw new SyncError("reconnect");
    if (historyDigest && !bank.value.complete) throw new SyncError("historyPartial");
    if (sources.status === "rejected") throw sources.reason;
    const source = findPluggySyncSource(sources.value, link);
    if (!source) throw new SyncError("unavailable");
    bankBalance = providerBankBalance(source);
    const currentScope = {
      ...scope,
      lastAttemptAt: attemptAt,
      settings: { clientId: conn.clientId, itemIds: { has: link.itemId } },
    };
    const [transactionResult, cardSnapshot] = await Promise.all([
      !consultation && firstDay <= lastDay
        ? pluggyTransactions(conn.apiKey, link.providerAccountId, firstDay, lastDay).then(
            (rows) => ({ ok: true as const, rows }),
            (error: unknown) => ({ ok: false as const, error }),
          )
        : Promise.resolve({ ok: true as const, rows: [] }),
      link.creditCardId
        ? loadPluggyCardSnapshot(conn.apiKey, source, link.cardSnapshot).catch(() => undefined)
        : undefined,
    ]);
    if (!transactionResult.ok) {
      if (cardSnapshot) {
        await prisma.pluggyLink.updateMany({
          where: { ...currentScope, ...modeScope, ...(auto ? { autoSync: true } : {}) },
          data: { cardSnapshot },
        });
      }
      throw transactionResult.error;
    }
    const transactions = transactionResult.rows;
    const retroactive =
      coverageRange && historyDigest ? pluggyHistoryRows(link, transactions, coverageRange) : undefined;
    if (coverageRange && retroactive && pluggyHistoryDigest(link, coverageRange, retroactive) !== historyDigest) {
      throw new SyncError("historyChanged");
    }
    const bankRows =
      retroactive?.kind === "bank"
        ? retroactive.rows
        : link.bankAccountId && !consultation
          ? parsePluggyBankRows(transactions, firstDay, lastDay)
          : [];
    const cardRows =
      retroactive?.kind === "card"
        ? retroactive.rows
        : link.creditCardId && !consultation
          ? cardReviewRows(transactions, firstDay, lastDay)
          : [];
    const merchants =
      mode === "automatic" && !coverageRange && (bankRows.length || cardRows.some(({ autoEligible }) => autoEligible))
        ? await loadMerchantCandidates(user.id)
        : [];

    return await serializable(async (tx) => {
      const current = await tx.pluggyLink.findFirst({
        where: currentScope,
      });
      if (!current) throw new SyncError("unavailable");
      if (resolvePluggyImportMode(current) !== mode) throw new SyncError("modeChanged");
      if (coverageRange && awaitingInitialReview(current)) throw new SyncError("initialHistoryRequired");
      const stageOnly = hasInitialBankReview(current.pendingReview);
      if (auto && !current.autoSync) {
        await tx.pluggySyncRun.update({
          where: { id: run.id, userId: user.id },
          data: { status: "blocked", finishedAt: new Date(), issue },
        });
        return null;
      }
      if (!consultation && initialReview !== stageOnly) throw new SyncError("reviewChanged");

      const lastResult = readPluggySyncStatus(current.lastResult);
      const observedProviderUpdatedAt = providerUpdatedAt?.toISOString() ?? lastResult.observedProviderUpdatedAt;
      const balance = current.bankAccountId
        ? { bankBalance: latestBankBalance(lastResult.bankBalance, bankBalance) }
        : {};
      if (consultation) {
        await tx.pluggyLink.update({
          where: { id: current.id, lastAttemptAt: attemptAt },
          data: {
            cardSnapshot,
            lastResult: {
              ...lastResult.summary,
              issue,
              observedProviderUpdatedAt,
              windowAnchorAt: syncWindowAnchor(current)?.toISOString() ?? null,
              ...balance,
            },
            lastError: null,
          },
        });
        await tx.pluggySyncRun.update({
          where: { id: run.id, userId: user.id },
          data: { status: successfulRunStatus(false, issue), finishedAt: new Date(), issue },
        });
        return { added: 0, review: 0, alreadyPresent: 0, blocked: false, complete: bank.value.complete };
      }

      let summary: PluggySyncSummary;
      let pendingReview: Prisma.InputJsonObject;
      let blocked = false;
      let entries: PluggySyncStoredEntry[];
      if (current.bankAccountId) {
        const holdForReview = stageOnly || mode === "review" || Boolean(coverageRange);
        const rules =
          !holdForReview && (bankRows.length || readReview(current.pendingReview, "bank").length)
            ? await loadImportRules(user.id, tx)
            : [];
        const result = await syncBankLedger(tx, {
          accountId: current.bankAccountId,
          user,
          rows: bankRows,
          previousReview: current.pendingReview,
          transactions,
          merchants,
          rules,
          stageOnly: holdForReview,
          holdFetchedForReview: mode === "review" || Boolean(coverageRange),
          holdPreviousForReview: mode === "review",
        });
        summary = { added: result.added, review: result.rows.length, alreadyPresent: result.alreadyPresent };
        pendingReview = {
          kind: "bank",
          rows: result.rows.map((row) => ({ ...row })),
          ...(stageOnly && (coverageRange || !bank.value.complete || result.blocked || result.rows.length)
            ? { initial: true }
            : {}),
        };
        blocked = result.blocked;
        entries = result.entries.map(({ externalId, status, transactionId, date, description, amountCents }) => ({
          kind: "bank",
          status,
          externalId,
          id: transactionId ?? null,
          date,
          description,
          amountCents,
        }));
      } else if (current.creditCardId) {
        const cardId = current.creditCardId;
        const previous = readReview(current.pendingReview, "card");
        const initialReviewed = cardInitialReviewedThrough(current.pendingReview);
        const autoAfter = !coverageRange && bank.value.complete && mode === "automatic" ? initialReviewed : null;
        const [identities, candidates, latestPaid] = await Promise.all([
          tx.pluggyCardTransaction.findMany({
            where: {
              creditCardId: cardId,
              ...cardIdentityFilter(
                cardRows.map(({ externalId, pluggyId }) => ({ externalId, sourcePluggyId: pluggyId })),
              ),
            },
            select: {
              externalId: true,
              cardExpenseId: true,
              sourceVersion: true,
              sourcePluggyId: true,
              cardExpense: { select: { amount: true } },
            },
          }),
          autoAfter
            ? getCardReviewCandidates(
                tx,
                user.id,
                cardId,
                cardRows.filter(({ autoEligible, date }) => autoEligible && date > autoAfter),
              )
            : [],
          autoAfter
            ? tx.cardExpense.findFirst({
                where: { userId: user.id, cardId, paidAt: { not: null } },
                select: { paidAt: true },
                orderBy: { paidAt: "desc" },
              })
            : null,
        ]);
        const plan = planCardSync({
          previous,
          current: cardRows,
          identities,
          candidates,
          autoAfter,
          paidThrough: latestPaid?.paidAt ? pluggyToday(latestPaid.paidAt) : null,
          completeWindow: bank.value.complete && !coverageRange ? { firstDay, lastDay } : null,
        });
        blocked = plan.rows.length > MAX_STATEMENT_ROWS;
        if (blocked && !previous.length) throw new SyncError("tooManyRows");
        const pending = blocked ? previous : plan.rows;
        const pendingIds = new Set(pending.map(({ externalId }) => externalId));
        entries = [
          ...pending.map(({ date, description, amountCents }): PluggySyncStoredEntry => ({
            kind: "card",
            status: "review",
            id: null,
            date,
            description,
            amountCents,
          })),
          ...plan.known.flatMap(({ row, expenseId }): PluggySyncStoredEntry[] =>
            pendingIds.has(row.externalId)
              ? []
              : [
                  {
                    kind: "card",
                    status: "known",
                    id: expenseId,
                    date: row.date,
                    description: row.description,
                    amountCents: row.amountCents,
                  },
                ],
          ),
        ];
        let added = 0;
        let alreadyPresent = plan.alreadyPresent;
        if (!blocked) {
          for (const { row, externalId } of coverageRange ? [] : plan.baseline) {
            await tx.pluggyCardTransaction.update({
              where: { creditCardId_externalId: { creditCardId: cardId, externalId } },
              data: { sourceVersion: cardSourceVersion(row), sourcePluggyId: row.sourcePluggyId },
            });
          }
          const rules = plan.automatic.some(({ expenseId }) => !expenseId) ? await loadImportRules(user.id, tx) : [];
          for (const { row, expenseId } of plan.automatic) {
            const cardExpenseId = expenseId ?? (await importCardPurchase(tx, user.id, cardId, row, merchants, rules));
            await tx.pluggyCardTransaction.create({
              data: {
                creditCardId: cardId,
                externalId: row.externalId,
                cardExpenseId,
                matchReason: expenseId ? "automatic" : "created",
                sourceVersion: cardSourceVersion(row),
                sourcePluggyId: row.sourcePluggyId,
              },
            });
            if (expenseId) alreadyPresent++;
            else added++;
            entries.push({
              kind: "card",
              status: expenseId ? "matched" : "created",
              externalId: row.externalId,
              id: cardExpenseId,
              date: row.date,
              description: row.description,
              amountCents: row.amountCents,
            });
          }
        }
        summary = { added, review: pending.length, alreadyPresent };
        const reviewedThrough =
          initialReviewed ?? (!blocked && !coverageRange && bank.value.complete && !pending.length ? today : null);
        pendingReview = cardPendingReview(pending, reviewedThrough);
      } else {
        throw new SyncError("unavailable");
      }

      const complete = !blocked && bank.value.complete;
      const advanceWindow = complete && !coverageRange;
      const blockedMessage = blocked ? (await getTranslations("pluggySync"))("tooManyRows") : null;
      await tx.pluggyLink.update({
        where: { id: current.id, lastAttemptAt: attemptAt },
        data: {
          lastSyncedAt: blocked || historyDigest ? undefined : attemptAt,
          providerUpdatedAt: advanceWindow ? providerUpdatedAt : undefined,
          pendingReview,
          cardSnapshot,
          lastResult: {
            ...(blocked ? lastResult.summary : summary),
            issue,
            observedProviderUpdatedAt,
            windowAnchorAt:
              (advanceWindow ? (providerUpdatedAt ?? attemptAt) : syncWindowAnchor(current))?.toISOString() ?? null,
            ...balance,
          },
          lastError: blockedMessage,
        },
      });
      await tx.pluggySyncRun.update({
        where: { id: run.id, userId: user.id },
        data: {
          status: successfulRunStatus(blocked, issue),
          finishedAt: new Date(),
          added: summary.added,
          alreadyPresent: summary.alreadyPresent ?? 0,
          review: summary.review,
          error: blockedMessage,
          issue,
          entries: storedHistoryEntries(entries),
        },
      });
      return { ...summary, blocked, complete };
    });
  } catch (error) {
    const failure = await syncFailure(error);
    if (error instanceof SyncError && error.key === "unavailable") issue = "unavailable";
    if (error instanceof PluggyError && error.code === "credentials") issue = "reconnect";
    const lastResult = readPluggySyncStatus(link.lastResult);
    await serializable(async (tx) => {
      await tx.pluggyLink.updateMany({
        where: { ...scope, ...modeScope, lastAttemptAt: attemptAt },
        data: {
          lastError: failure.error,
          lastResult: {
            ...lastResult.summary,
            issue,
            observedProviderUpdatedAt: providerUpdatedAt?.toISOString() ?? lastResult.observedProviderUpdatedAt,
            windowAnchorAt: syncWindowAnchor(link)?.toISOString() ?? null,
            ...(link.bankAccountId ? { bankBalance: latestBankBalance(lastResult.bankBalance, bankBalance) } : {}),
          },
        },
      });
      await tx.pluggySyncRun.updateMany({
        where: { id: run.id, userId: user.id, status: "running" },
        data: {
          status: error instanceof SyncError && error.key === "tooManyRows" ? "blocked" : "failed",
          finishedAt: new Date(),
          error: failure.error,
          issue,
        },
      });
    });
    throw error;
  }
}

function manualTrigger(link: SyncLink, initialOnly = false): PluggySyncTrigger {
  return initialOnly || hasInitialBankReview(link.pendingReview) || (link.creditCardId && !link.lastSyncedAt)
    ? "initial"
    : "manual";
}

async function syncManual(id: string, initialOnly: boolean): Promise<Result<PluggySyncSummary>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  try {
    if (!validId(id)) throw new SyncError("unavailable");
    const link = await prisma.pluggyLink.findFirst({ where: linkFilter(user.id, id) });
    if (!link || (initialOnly && !link.bankAccountId)) throw new SyncError("unavailable");
    if (initialOnly && resolvePluggyImportMode(link) === "consult") throw new SyncError("consultOnly");
    if (initialOnly && !hasInitialBankReview(link.pendingReview)) {
      return { ok: true, data: { added: 0, review: readReview(link.pendingReview, "bank").length } };
    }
    const result = await syncLink(user, link, manualTrigger(link, initialOnly), () => getPluggyConnection(user.id));
    if (!result) throw new SyncError("busy");
    if (result.blocked) throw new SyncError("tooManyRows");
    const { added, review, alreadyPresent } = result;
    return { ok: true, data: { added, review, alreadyPresent } };
  } catch (error) {
    return syncFailure(error);
  } finally {
    revalidatePath("/", "layout");
  }
}

export async function syncPluggyLink(id: string): Promise<Result<PluggySyncSummary>> {
  return syncManual(id, false);
}

function batchRetryAttempt(link: SyncLink & { syncRuns: { startedAt: Date; status: string }[] }) {
  const [run] = link.syncRuns;
  return run && RETRY_RUN_STATUSES.includes(run.status) && run.startedAt.getTime() === link.lastAttemptAt?.getTime()
    ? run.startedAt
    : undefined;
}

const latestRun = (userId: string) =>
  ({
    where: { userId },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    take: 1,
    select: { startedAt: true, status: true },
  }) satisfies Prisma.PluggySyncRunFindManyArgs;

export async function syncPluggyConnectionBatch(input: {
  itemId: string;
  retryLinkIds?: string[];
}): Promise<PluggyBatchResult> {
  const user = await pluggyAllowedUser();
  if (!user) return { ...(await pluggyOff()), retryable: false };
  try {
    const itemId = input?.itemId;
    const retryIds = input?.retryLinkIds;
    const unavailable = async () => ({
      ...(await syncFailure(new SyncError("unavailable"))),
      retryable: false as const,
    });
    if (
      typeof itemId !== "string" ||
      !UUID_PATTERN.test(itemId) ||
      (retryIds !== undefined &&
        (!Array.isArray(retryIds) ||
          !retryIds.length ||
          retryIds.length > MAX_BATCH_RETRY_LINKS ||
          !retryIds.every(validId) ||
          retryIds.length !== new Set(retryIds).size))
    ) {
      return unavailable();
    }
    const settings = await prisma.pluggySettings.findUnique({ where: { userId: user.id }, select: { itemIds: true } });
    const configured = settings?.itemIds.find((id) => id.toLowerCase() === itemId.toLowerCase());
    if (!configured) return unavailable();

    const scope = { ...linkFilter(user.id), itemId: configured };
    const include = { syncRuns: latestRun(user.id) };
    const links = await prisma.pluggyLink.findMany({
      where: { ...scope, ...(retryIds ? { id: { in: retryIds } } : {}) },
      include,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    if (retryIds && (links.length !== retryIds.length || links.some((link) => !batchRetryAttempt(link)))) {
      return unavailable();
    }

    let connection: Promise<Connection> | undefined;
    let provider: ReturnType<typeof readSyncProvider> | undefined;
    const getConnection = () => (connection ??= getPluggyConnection(user.id));
    const readProvider: typeof readSyncProvider = (apiKey) => (provider ??= readSyncProvider(apiKey, configured));
    const results: PluggyBatchLinkResult[] = [];
    const retryCandidates: string[] = [];

    try {
      for (let start = 0; start < links.length; start += CONNECTION_CONCURRENCY) {
        const batch = await Promise.all(
          links.slice(start, start + CONNECTION_CONCURRENCY).map(async (link) => {
            try {
              const result = await syncLink(user, link, manualTrigger(link), getConnection, {
                readProvider,
                retryAttempt: retryIds ? batchRetryAttempt(link) : undefined,
              });
              if (!result) throw new SyncError("busy");
              if (result.blocked) throw new SyncError("tooManyRows");
              const status = result.complete || result.existingReview ? "success" : "partial";
              return {
                id: link.id,
                status,
                added: result.added,
                review: result.review,
                alreadyPresent: result.alreadyPresent ?? 0,
              } satisfies PluggyBatchLinkResult;
            } catch (error) {
              const failure = await syncFailure(error);
              return {
                id: link.id,
                status: error instanceof SyncError && error.key === "busy" ? "skipped" : "failed",
                error: failure.error,
              } satisfies PluggyBatchLinkResult;
            }
          }),
        );
        results.push(...batch);
        retryCandidates.push(...batch.filter(({ status }) => status !== "success").map(({ id }) => id));
      }

      const failed = retryCandidates.length
        ? await prisma.pluggyLink.findMany({ where: { ...scope, id: { in: retryCandidates } }, include })
        : [];
      const retryLinkIds: string[] = [];
      let retryAt = 0;
      for (const link of failed) {
        const attempt = batchRetryAttempt(link);
        if (!attempt) continue;
        retryLinkIds.push(link.id);
        retryAt = Math.max(retryAt, attempt.getTime() + MANUAL_INTERVAL);
      }
      return {
        ok: true,
        data: { links: results, retryLinkIds, retryAt: retryAt ? new Date(retryAt).toISOString() : null },
      };
    } finally {
      if (links.length) revalidatePath("/", "layout");
    }
  } catch (error) {
    return syncFailure(error);
  }
}

export async function stagePluggyLinkHistory(id: string): Promise<Result<PluggySyncSummary>> {
  return syncManual(id, true);
}

type HistoryRangeInput = { id: string; fromDay: string; toDay: string };

async function stageHistoricalRange(
  input: HistoryRangeInput & { digest?: string },
  requirePreview: boolean,
): Promise<Result<PluggySyncSummary & { coverageConfirmed: boolean }>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  const range = requestedPluggySyncRange(input?.fromDay, input?.toDay);
  if (!range) {
    const t = await getTranslations("pluggy.errors");
    return { ok: false, error: t("checkPeriod") };
  }

  try {
    if (!validId(input?.id)) throw new SyncError("unavailable");
    const digest = requirePreview ? input.digest : undefined;
    if (requirePreview && (typeof digest !== "string" || !/^[\w-]{43}$/.test(digest))) {
      throw new SyncError("historyChanged");
    }
    const link = await prisma.pluggyLink.findFirst({
      where: {
        ...linkFilter(user.id, input.id),
        ...(requirePreview ? {} : { bankAccount: { is: { userId: user.id, archivedAt: null } } }),
      },
    });
    if (!link || (!requirePreview && !link.bankAccountId)) throw new SyncError("unavailable");
    const result = await syncLink(user, link, "manual", () => getPluggyConnection(user.id), {
      coverageRange: range,
      historyDigest: digest,
    });
    if (!result) throw new SyncError("busy");
    if (result.blocked) throw new SyncError("tooManyRows");
    return {
      ok: true,
      data: {
        added: result.added,
        review: result.review,
        alreadyPresent: result.alreadyPresent,
        coverageConfirmed: result.complete,
      },
    };
  } catch (error) {
    return syncFailure(error);
  } finally {
    revalidatePath("/", "layout");
  }
}

export async function stagePluggyCoverageRange(input: HistoryRangeInput) {
  return stageHistoricalRange(input, false);
}

export async function stagePluggyHistoryPreview(input: HistoryRangeInput & { digest: string }) {
  return stageHistoricalRange(input, true);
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
    const links = candidates.filter(
      (link) =>
        resolvePluggyImportMode(link) === "consult" ||
        !hasInitialBankReview(link.pendingReview) ||
        readReview(link.pendingReview, "bank").length === 0,
    );
    let connection: Promise<Connection> | undefined;
    const getConnection = () => (connection ??= getPluggyConnection(user.id));
    const summary = { added: 0, review: 0, alreadyPresent: 0 };
    let failure: { error: unknown } | null = null;

    for (let start = 0; start < links.length; start += AUTO_CONCURRENCY) {
      const batch = await Promise.allSettled(
        links.slice(start, start + AUTO_CONCURRENCY).map((link) => syncLink(user, link, "automatic", getConnection)),
      );
      for (const result of batch) {
        if (result.status === "rejected") failure ??= { error: result.reason };
        else if (result.value) {
          summary.added += result.value.added;
          summary.review += result.value.review;
          summary.alreadyPresent += result.value.alreadyPresent ?? 0;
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

export async function loadPluggyCardReview(id: string): Promise<Result<{ rows: CardReviewWithRules[] }>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  try {
    if (!validId(id)) throw new SyncError("unavailable");
    const link = await prisma.pluggyLink.findFirst({ where: linkFilter(user.id, id) });
    if (!link?.creditCardId) throw new SyncError("unavailable");
    const rows = readReview(link.pendingReview, "card");
    const [candidates, rules] = await Promise.all([
      getCardReviewCandidates(prisma, user.id, link.creditCardId, rows),
      rows.some(({ issue }) => !issue) ? loadImportRules(user.id) : [],
    ]);
    const merchantNames = new Map(rules.map(({ merchantId, merchantName }) => [merchantId, merchantName]));
    const categoryNames = new Map(rules.map(({ categoryId, categoryName }) => [categoryId, categoryName]));
    const tagNames = new Map(rules.flatMap(({ tags = [] }) => tags.map(({ id, name }) => [id, name] as const)));
    const batch = unmatchedCardReviewIds(rows, candidates);
    return {
      ok: true,
      data: {
        rows: rows.map((row) => {
          const entry = { ...cardReviewEntry(row, candidates), canImportInBatch: batch.has(row.externalId) };
          if (row.issue) return entry;
          const defaults = cardRuleDefaults(row, rules);
          return {
            ...entry,
            importDefaults: {
              description: defaults.description,
              merchant: defaults.merchantId ? (merchantNames.get(defaults.merchantId) ?? undefined) : undefined,
              category: defaults.categoryId ? (categoryNames.get(defaults.categoryId) ?? undefined) : undefined,
              ...(defaults.tagIds ? { tags: defaults.tagIds.flatMap((id) => tagNames.get(id) ?? []) } : {}),
            },
          };
        }),
      },
    };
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
        (decision.action !== "import" &&
          decision.action !== "importUnmatched" &&
          decision.action !== "match" &&
          decision.action !== "skip") ||
        (decision.action === "match" && (!validId(decision.expenseId) || expenseIds.has(decision.expenseId)))
      ) {
        throw new SyncError("invalidDecision");
      }
      allIds.add(decision.externalId);
      if (decision.action === "match" && decision.expenseId) expenseIds.add(decision.expenseId);
    }

    const imports = decisions.some(({ action }) => action === "import" || action === "importUnmatched");
    const batchIds = new Set(
      decisions.filter(({ action }) => action === "importUnmatched").map(({ externalId }) => externalId),
    );
    const merchants = imports ? await loadMerchantCandidates(user.id) : [];
    const summary = await serializable(async (tx) => {
      const link = await tx.pluggyLink.findFirst({ where: linkFilter(user.id, id) });
      const cardId = link?.creditCardId;
      if (!link || !cardId) throw new SyncError("unavailable");

      const rows = readReview(link.pendingReview, "card");
      const byId = new Map(rows.map((row) => [row.externalId, row]));
      const selectedRows = rows.filter(({ externalId }) => allIds.has(externalId));
      if (batchIds.size) {
        const batchRows = selectedRows.filter(({ externalId }) => batchIds.has(externalId));
        const candidates = await getCardReviewCandidates(tx, user.id, cardId, batchRows);
        if (unmatchedCardReviewIds(rows, candidates, batchRows).size !== batchIds.size)
          throw new SyncError("reviewChanged");
      }
      const known = await tx.pluggyCardTransaction.findMany({
        where: { creditCardId: cardId, ...cardIdentityFilter(selectedRows) },
        select: { externalId: true, sourcePluggyId: true, sourceVersion: true, cardExpenseId: true },
      });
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
      const rules = imports ? await loadImportRules(user.id, tx) : [];
      let added = 0;
      let alreadyPresent = 0;
      for (const decision of decisions) {
        const row = byId.get(decision.externalId);
        if (!row || cardReviewVersion(row) !== decision.version) throw new SyncError("reviewChanged");
        if (row.issue && decision.action !== "skip") throw new SyncError("invalidDecision");

        const identity =
          known.find((entry) => entry.externalId === row.externalId) ??
          known.find(
            (entry) =>
              row.sourcePluggyId &&
              (entry.sourcePluggyId === row.sourcePluggyId || entry.externalId === `pluggy:${row.sourcePluggyId}`),
          );
        if (identity && (identity.cardExpenseId || !isCardNoticeVersion(identity.sourceVersion))) {
          if (!row.issue || decision.action !== "skip") throw new SyncError("reviewChanged");
          if (row.issue !== "missing") {
            await tx.pluggyCardTransaction.update({
              where: { creditCardId_externalId: { creditCardId: cardId, externalId: identity.externalId } },
              data: { sourceVersion: cardSourceVersion(row), sourcePluggyId: row.sourcePluggyId },
            });
          }
          continue;
        }

        let cardExpenseId: string | null = null;
        let matchReason: "manual" | "created" | null = null;
        if (decision.action === "match") {
          const expense = decision.expenseId && expenses.get(decision.expenseId);
          if (!expense || expense.pluggyTransaction || !isCardReviewMatch(row, expense))
            throw new SyncError("reviewChanged");
          cardExpenseId = expense.id;
          matchReason = "manual";
          alreadyPresent++;
        } else if (decision.action === "import" || decision.action === "importUnmatched") {
          cardExpenseId = await importCardPurchase(tx, user.id, cardId, row, merchants, rules);
          matchReason = "created";
          added++;
        }

        const data = {
          cardExpenseId,
          linkedAt: matchReason ? new Date() : null,
          matchReason,
          sourceVersion: row.issue ? cardNoticeVersion(row) : cardSourceVersion(row),
          sourcePluggyId: row.sourcePluggyId,
        };
        if (identity) {
          await tx.pluggyCardTransaction.update({
            where: { creditCardId_externalId: { creditCardId: cardId, externalId: identity.externalId } },
            data,
          });
        } else {
          await tx.pluggyCardTransaction.create({
            data: { creditCardId: cardId, externalId: row.externalId, ...data },
          });
        }
      }

      const remaining = rows.filter(({ externalId }) => !allIds.has(externalId));
      const initialReviewed =
        cardInitialReviewedThrough(link.pendingReview) ?? (remaining.length ? null : pluggyToday());
      const result = { added, review: remaining.length, alreadyPresent };
      await tx.pluggyLink.update({
        where: { id: link.id },
        data: { pendingReview: cardPendingReview(remaining, initialReviewed) },
      });
      return result;
    });

    revalidatePath("/", "layout");
    return { ok: true, data: summary };
  } catch (error) {
    return syncFailure(error);
  }
}
