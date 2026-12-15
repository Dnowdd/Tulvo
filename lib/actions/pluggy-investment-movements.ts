"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { decryptSecret } from "@/lib/ai/crypto";
import { isoDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { PluggyError, pluggyApiKey, pluggyItem } from "@/lib/pluggy/client";
import { PLUGGY_MAX_DAYS } from "@/lib/pluggy/config";
import { pluggyAllowedUser } from "@/lib/pluggy/connection";
import {
  INVESTMENT_MATCH_DAYS,
  investmentMovementCandidates,
  investmentMovementSignedCash,
  investmentMovementsCache,
  investmentMovementVersion,
  matchesInvestmentMovement,
  readInvestmentMovements,
  savedInvestmentMatchId,
} from "@/lib/pluggy/investment-movement-match";
import { fetchPluggyInvestmentMovements, type PluggyInvestmentMovement } from "@/lib/pluggy/investment-movements";
import { pluggyToday } from "@/lib/pluggy/statement";
import { pluggySyncIssue } from "@/lib/pluggy/sync-status";
import { prisma } from "@/lib/prisma";

const DAY_MS = 86_400_000;
const WAIT_MS = 60_000;
const MAX_CANDIDATE_ROWS = 8_000;
const MAX_CANDIDATES = 10;
const NAMESPACE = "pluggyPositions.movements.errors";

type ErrorKey = "unavailable" | "load" | "refresh" | "busy" | "reconnect" | "save" | "alreadyMatched" | "changed";
type Failure = { ok: false; error: string };
type Mutation = { ok: true } | Failure;
type TransactionView = {
  id: string;
  accountId: string;
  accountName: string;
  description: string;
  day: string;
  amountCents: number;
};
type MatchedTransaction = TransactionView & { valid: boolean; holdingId: string; holdingName: string };

export type PluggyInvestmentMovementsData = {
  canRefresh: boolean;
  availability: "empty" | "partial" | "complete";
  checkedAt: string | null;
  accounts: { id: string; name: string; linked: boolean }[];
  accountId: string | null;
  movements: (PluggyInvestmentMovement & {
    version: string;
    match: MatchedTransaction | null;
    candidates: TransactionView[];
  })[];
  savedMatches: {
    id: string;
    transactionId: string;
    description: string;
    day: string;
    accountName: string;
    amountCents: number;
    holdingName: string;
  }[];
};

const transactionFields = {
  id: true,
  accountId: true,
  description: true,
  date: true,
  amount: true,
  account: { select: { name: true } },
} as const;

type LedgerTransaction = Prisma.TransactionGetPayload<{ select: typeof transactionFields }>;

function present(entry: LedgerTransaction): TransactionView {
  return {
    id: entry.id,
    accountId: entry.accountId,
    accountName: entry.account.name,
    description: entry.description,
    day: isoDay(entry.date),
    amountCents: entry.amount.times(100).toNumber(),
  };
}

function validId(value: unknown, max = 100): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max && /^[\w-]+$/.test(value);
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

async function activeLink(db: Prisma.TransactionClient, userId: string, holdingId: string) {
  const link = await db.pluggyInvestmentLink.findFirst({
    where: { userId, holdingId, holding: { userId, archivedAt: null } },
    select: {
      holdingId: true,
      userId: true,
      clientId: true,
      itemId: true,
      investmentId: true,
      movementsSnapshot: true,
      settings: { select: { clientId: true, clientSecretEncrypted: true, itemIds: true } },
    },
  });
  return link?.clientId === link?.settings.clientId && link?.settings.itemIds.includes(link.itemId) ? link : null;
}

type ActiveLink = NonNullable<Awaited<ReturnType<typeof activeLink>>>;
function sourceWhere({ userId, clientId, itemId, investmentId }: ActiveLink) {
  return { userId, clientId, itemId, investmentId };
}

function historyScope(userId: string, holdingId: string, link: ActiveLink | null) {
  return {
    userId,
    transaction: { userId, account: { userId } },
    OR: [{ holdingId }, ...(link ? [sourceWhere(link)] : [])],
  };
}

function updateScope(link: ActiveLink) {
  return {
    ...sourceWhere(link),
    holdingId: link.holdingId,
    holding: { userId: link.userId, archivedAt: null },
    settings: {
      clientId: link.clientId,
      clientSecretEncrypted: link.settings.clientSecretEncrypted,
      itemIds: { has: link.itemId },
    },
  };
}

function eligibility(userId: string, accountIds: string[]) {
  return {
    userId,
    accountId: { in: accountIds },
    account: { userId, archivedAt: null },
    cofrinhoMovement: { is: null },
    subscriptionCharge: { is: null },
    transferGroupId: null,
  } satisfies Prisma.TransactionWhereInput;
}

export async function loadPluggyInvestmentMovements(input: {
  holdingId: string;
  accountId?: string;
}): Promise<{ ok: true; data: PluggyInvestmentMovementsData } | Failure> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations(NAMESPACE);
  if (!user || !validId(input?.holdingId) || (input.accountId !== undefined && !validId(input.accountId)))
    return { ok: false, error: t("unavailable") };
  try {
    const [link, holding] = await Promise.all([
      activeLink(prisma, user.id, input.holdingId),
      prisma.holding.findFirst({
        where: { id: input.holdingId, userId: user.id, archivedAt: null },
        select: { id: true },
      }),
    ]);
    if (!holding) return { ok: false, error: t("unavailable") };
    const cache = link ? readInvestmentMovements(link.movementsSnapshot, link) : null;
    const rows = cache?.movements ?? [];
    const accounts = (
      await prisma.bankAccount.findMany({
        where: { userId: user.id, archivedAt: null },
        select: { id: true, name: true, pluggyLink: { select: { itemId: true, userId: true } } },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      })
    ).map(({ id, name, pluggyLink }) => ({
      id,
      name,
      linked: Boolean(link && pluggyLink?.userId === user.id && pluggyLink.itemId === link.itemId),
    }));
    if (input.accountId && !accounts.some(({ id }) => id === input.accountId))
      return { ok: false, error: t("unavailable") };
    const linkedAccounts = accounts.filter(({ linked }) => linked);
    const accountId = input.accountId ?? (linkedAccounts.length === 1 ? linkedAccounts[0].id : null);
    const accountIds = accountId ? [accountId] : linkedAccounts.map(({ id }) => id);
    const signedAmounts = [
      ...new Set(
        rows.flatMap((row) => {
          const cents = investmentMovementSignedCash(row);
          return cents === null ? [] : [cents / 100];
        }),
      ),
    ];
    const dates = rows.map(({ day }) => Date.parse(day));
    const [matches, transactions] = await Promise.all([
      prisma.pluggyInvestmentMovementMatch.findMany({
        where: historyScope(user.id, holding.id, link),
        orderBy: [{ createdAt: "desc" }, { transactionId: "asc" }],
        select: {
          movementId: true,
          holdingId: true,
          clientId: true,
          itemId: true,
          investmentId: true,
          transactionId: true,
          holding: { select: { name: true } },
          transaction: {
            select: {
              ...transactionFields,
              account: { select: { name: true, userId: true, archivedAt: true } },
              transferGroupId: true,
              cofrinhoMovement: { select: { id: true } },
              subscriptionCharge: { select: { id: true } },
            },
          },
        },
      }),
      signedAmounts.length && accountIds.length && dates.length
        ? prisma.transaction.findMany({
            where: {
              ...eligibility(user.id, accountIds),
              investmentMovementMatch: { is: null },
              amount: { in: signedAmounts },
              date: {
                gte: new Date(Math.min(...dates) - INVESTMENT_MATCH_DAYS * DAY_MS),
                lte: new Date(Math.max(...dates) + INVESTMENT_MATCH_DAYS * DAY_MS),
              },
            },
            select: transactionFields,
            orderBy: [{ date: "desc" }, { id: "asc" }],
            take: MAX_CANDIDATE_ROWS + 1,
          })
        : [],
    ]);
    const matched = new Map<string, (typeof matches)[number]>();
    const movementIds = new Set(rows.map(({ id }) => id));
    const savedMatches = matches.flatMap((entry): PluggyInvestmentMovementsData["savedMatches"] => {
      if (
        link &&
        entry.clientId === link.clientId &&
        entry.itemId === link.itemId &&
        entry.investmentId === link.investmentId &&
        movementIds.has(entry.movementId)
      ) {
        matched.set(entry.movementId, entry);
        return [];
      }
      const { description, day, accountName, amountCents } = present(entry.transaction);
      return [
        {
          id: savedInvestmentMatchId(entry),
          transactionId: entry.transactionId,
          description,
          day,
          accountName,
          amountCents,
          holdingName: entry.holding.name,
        },
      ];
    });
    const transactionIds = [
      ...new Set([
        ...transactions.map(({ id }) => id),
        ...[...matched.values()].map(({ transactionId }) => transactionId),
      ]),
    ];
    const settlements = transactionIds.length
      ? await prisma.debt.findMany({
          where: { userId: user.id, settleTransactionId: { in: transactionIds } },
          select: { settleTransactionId: true },
        })
      : [];
    const settlesDebt = new Set(settlements.map(({ settleTransactionId }) => settleTransactionId));
    const candidatesByAmount = new Map<number, TransactionView[]>();
    for (const row of transactions.slice(0, MAX_CANDIDATE_ROWS)) {
      if (settlesDebt.has(row.id)) continue;
      const transaction = present(row);
      const group = candidatesByAmount.get(transaction.amountCents);
      if (group) group.push(transaction);
      else candidatesByAmount.set(transaction.amountCents, [transaction]);
    }
    return {
      ok: true,
      data: {
        canRefresh: Boolean(link),
        availability: cache
          ? cache.partial || transactions.length > MAX_CANDIDATE_ROWS
            ? "partial"
            : "complete"
          : "empty",
        checkedAt: cache?.checkedAt ?? null,
        accounts,
        accountId,
        savedMatches,
        movements: !link
          ? []
          : rows.map((row) => {
              const existing = matched.get(row.id);
              const transaction = existing ? present(existing.transaction) : null;
              const match =
                existing && transaction
                  ? {
                      ...transaction,
                      holdingId: existing.holdingId,
                      holdingName: existing.holding.name,
                      valid:
                        existing.transaction.account.userId === user.id &&
                        !existing.transaction.account.archivedAt &&
                        matchesInvestmentMovement(row, {
                          ...transaction,
                          hasCofrinho: Boolean(existing.transaction.cofrinhoMovement),
                          hasTransferGroup: existing.transaction.transferGroupId !== null,
                          hasSubscription: Boolean(existing.transaction.subscriptionCharge),
                          settlesDebt: settlesDebt.has(transaction.id),
                        }),
                    }
                  : null;
              const amountCents = investmentMovementSignedCash(row);
              const candidates =
                !match && amountCents !== null && transactions.length <= MAX_CANDIDATE_ROWS
                  ? investmentMovementCandidates(row, candidatesByAmount.get(amountCents) ?? []).slice(
                      0,
                      MAX_CANDIDATES,
                    )
                  : [];
              return { ...row, version: investmentMovementVersion(link, row), match, candidates };
            }),
      },
    };
  } catch {
    return { ok: false, error: t("load") };
  }
}

export async function refreshPluggyInvestmentMovements(input: { holdingId: string }): Promise<Mutation> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations(NAMESPACE);
  const failure = (key: ErrorKey): Failure => ({ ok: false, error: t(key) });
  if (!user || !validId(input?.holdingId)) return failure("unavailable");
  try {
    const link = await activeLink(prisma, user.id, input.holdingId);
    if (!link) return failure("unavailable");
    const scope = updateScope(link);
    const prefix = `${link.itemId}:`;
    if (!link.investmentId.startsWith(prefix)) return failure("unavailable");
    const rawId = link.investmentId.slice(prefix.length);
    if (!validId(rawId, 160)) return failure("unavailable");
    const claimedAt = new Date();
    const claim = await prisma.pluggyInvestmentLink.updateMany({
      where: {
        ...scope,
        OR: [{ movementsCheckedAt: null }, { movementsCheckedAt: { lte: new Date(claimedAt.getTime() - WAIT_MS) } }],
      },
      data: { movementsCheckedAt: claimedAt },
    });
    if (!claim.count) return failure("busy");
    const apiKey = await pluggyApiKey(link.clientId, decryptSecret(link.settings.clientSecretEncrypted));
    const item = await pluggyItem(apiKey, link.itemId);
    const issue = pluggySyncIssue(item);
    if (issue === "reconnect") return failure("reconnect");
    if (issue === "unavailable") return failure("refresh");
    const fromDay = isoDay(new Date(Date.parse(pluggyToday(claimedAt)) - PLUGGY_MAX_DAYS * DAY_MS));
    const { movements, partial } = await fetchPluggyInvestmentMovements(apiKey, rawId, fromDay);
    const checkedAt = new Date().toISOString();
    const result = await prisma.pluggyInvestmentLink.updateMany({
      where: { ...scope, movementsCheckedAt: claimedAt },
      data: {
        movementsSnapshot: investmentMovementsCache(link, { checkedAt, partial: partial || issue !== null, movements }),
      },
    });
    if (!result.count) return failure("changed");
    revalidatePath("/open-finance/positions");
    return { ok: true };
  } catch (error) {
    return failure(error instanceof PluggyError && error.code === "credentials" ? "reconnect" : "refresh");
  }
}

type MovementInput = { holdingId: string; movementId: string; version: string; transactionId: string };
type LinkInput = MovementInput & { accountId?: string };

async function editInvestmentMovement(input: LinkInput, remove: boolean): Promise<Mutation> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations(NAMESPACE);
  if (
    !user ||
    !validId(input?.holdingId) ||
    !validId(input.movementId, 180) ||
    typeof input.version !== "string" ||
    !/^[\w-]{43}$/.test(input.version) ||
    !validId(input.transactionId) ||
    (input.accountId !== undefined && !validId(input.accountId))
  ) {
    return { ok: false, error: t("unavailable") };
  }
  try {
    const failure = await serializable<ErrorKey | null>(async (tx) => {
      const link = await activeLink(tx, user.id, input.holdingId);
      if (!link) return "unavailable";
      const cache = readInvestmentMovements(link.movementsSnapshot, link);
      const movement = cache?.movements.find(({ id }) => id === input.movementId);
      if (!movement || investmentMovementVersion(link, movement) !== input.version) return "changed";
      const movementScope = { ...sourceWhere(link), movementId: movement.id };
      const where = { userId_clientId_itemId_investmentId_movementId: movementScope };
      const { transactionId, accountId } = input;
      if (remove) {
        const removed = await tx.pluggyInvestmentMovementMatch.deleteMany({
          where: { ...movementScope, transactionId },
        });
        if (removed.count) return null;
        const current = await tx.pluggyInvestmentMovementMatch.findUnique({ where, select: { transactionId: true } });
        return current ? "changed" : null;
      }

      const transaction = await tx.transaction.findFirst({
        where: {
          id: transactionId,
          userId: user.id,
          cofrinhoMovement: { is: null },
          subscriptionCharge: { is: null },
          transferGroupId: null,
          account: {
            userId: user.id,
            archivedAt: null,
            ...(accountId ? { id: accountId } : { pluggyLink: { itemId: link.itemId, userId: user.id } }),
          },
        },
        select: transactionFields,
      });
      if (!transaction || !matchesInvestmentMovement(movement, present(transaction))) return "changed";
      if (
        await tx.debt.findFirst({
          where: { userId: user.id, settleTransactionId: transaction.id },
          select: { id: true },
        })
      )
        return "changed";
      const existing = await tx.pluggyInvestmentMovementMatch.findUnique({
        where,
        select: { transactionId: true },
      });
      if (existing) return existing.transactionId === transactionId ? null : "alreadyMatched";
      await tx.pluggyInvestmentMovementMatch.create({
        data: { ...movementScope, holdingId: link.holdingId, transactionId },
      });
      return null;
    });
    if (failure) return { ok: false, error: t(failure) };
    revalidatePath("/open-finance/positions");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: t(prismaCode(error) === "P2002" ? "alreadyMatched" : "save") };
  }
}

export async function linkPluggyInvestmentMovement(input: LinkInput): Promise<Mutation> {
  return editInvestmentMovement(input, false);
}

export async function unlinkPluggyInvestmentMovement(input: MovementInput): Promise<Mutation> {
  return editInvestmentMovement(input, true);
}

export async function unlinkSavedPluggyInvestmentMovement(input: {
  holdingId: string;
  id: string;
  transactionId: string;
}): Promise<Mutation> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations(NAMESPACE);
  if (
    !user ||
    !validId(input?.holdingId) ||
    !validId(input.transactionId) ||
    typeof input.id !== "string" ||
    !/^[\w-]{43}$/.test(input.id)
  ) {
    return { ok: false, error: t("unavailable") };
  }
  const { holdingId, transactionId, id } = input;
  try {
    const failure = await serializable<ErrorKey | null>(async (tx) => {
      const [holding, link] = await Promise.all([
        tx.holding.findFirst({ where: { id: holdingId, userId: user.id, archivedAt: null }, select: { id: true } }),
        activeLink(tx, user.id, holdingId),
      ]);
      if (!holding) return "unavailable";
      const match = await tx.pluggyInvestmentMovementMatch.findFirst({
        where: { ...historyScope(user.id, holdingId, link), transactionId },
        select: {
          holdingId: true,
          clientId: true,
          itemId: true,
          investmentId: true,
          movementId: true,
          transactionId: true,
        },
      });
      if (!match) return null;
      if (savedInvestmentMatchId(match) !== id) return "changed";
      const removed = await tx.pluggyInvestmentMovementMatch.deleteMany({ where: { ...match, userId: user.id } });
      return removed.count ? null : "changed";
    });
    if (failure) return { ok: false, error: t(failure) };
    revalidatePath("/open-finance/positions");
    return { ok: true };
  } catch {
    return { ok: false, error: t("save") };
  }
}
