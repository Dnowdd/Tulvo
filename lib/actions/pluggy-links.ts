"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { isoDay, parseDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { oldPluggyReview, type PluggyOldReview } from "@/lib/pluggy/alerts";
import { compareBankBalance, providerBankBalance, type PluggyBalanceComparison } from "@/lib/pluggy/bank-balance";
import { loadPluggyCardSnapshot, readPluggyCardSnapshot } from "@/lib/pluggy/card-details";
import { pluggyImportModes, resolvePluggyImportMode, type PluggyImportMode } from "@/lib/pluggy/import-mode";
import { prisma } from "@/lib/prisma";
import { PLUGGY_MAX_DAYS, UUID_PATTERN } from "@/lib/pluggy/config";
import {
  getPluggyConnection,
  getPluggySources,
  pluggyAccountLast4,
  pluggyAccountName,
  pluggyAllowedUser,
  pluggyFailure,
  pluggyOff,
} from "@/lib/pluggy/connection";
import { pluggyToday } from "@/lib/pluggy/statement";
import { cardInitialReviewedThrough, hasInitialBankReview, readReview } from "@/lib/pluggy/sync-review";
import { readPluggySyncStatus } from "@/lib/pluggy/sync-status";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface PluggySourceOption {
  id: string;
  itemId: string;
  name: string;
  last4: string | null;
  balance: number;
  kind: "BANK" | "CREDIT_CARD";
}

export interface PluggyLinkDto {
  id: string;
  itemId: string;
  providerAccountId: string;
  name: string;
  last4: string | null;
  bankAccountId: string | null;
  creditCardId: string | null;
  autoSync: boolean;
  autoImportCard: boolean;
  importMode: PluggyImportMode;
  importFrom: string;
  lastSyncedAt: string | null;
  lastAttemptAt: string | null;
  providerUpdatedAt: string | null;
  lastError: string | null;
  lastResult: ReturnType<typeof readPluggySyncStatus>["summary"];
  lastSyncIssue: ReturnType<typeof readPluggySyncStatus>["issue"];
  pendingReview: number;
  oldReview: PluggyOldReview | null;
  initialReview: boolean;
  cardSnapshot: ReturnType<typeof readPluggyCardSnapshot>;
  balanceComparison: PluggyBalanceComparison | null;
}

interface CreatePluggyLinkInput {
  providerAccountId: string;
  bankAccountId?: string;
  creditCardId?: string;
  newBankAccount?: { name: string; bank: string };
  autoSync?: boolean;
  importFrom?: string;
}

const recordId = z.string().min(1).max(100);
const createInput = z.object({
  providerAccountId: z.string().regex(UUID_PATTERN),
  bankAccountId: recordId.optional(),
  creditCardId: recordId.optional(),
  newBankAccount: z
    .object({ name: z.string().trim().min(1).max(40), bank: z.string().trim().min(1).max(40) })
    .optional(),
  autoSync: z.boolean().optional(),
  importFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});
const updateInput = z.union([
  z.strictObject({ id: recordId, autoSync: z.boolean() }),
  z.strictObject({ id: recordId, autoImportCard: z.boolean() }),
  z.strictObject({ id: recordId, importMode: z.enum(pluggyImportModes) }),
]);

function balanceInclude(userId: string, day: string) {
  return {
    bankAccount: {
      select: {
        balance: true,
        _count: { select: { transactions: { where: { userId, date: { gt: parseDay(day) } } } } },
      },
    },
  } satisfies Prisma.PluggyLinkInclude;
}

type LinkWithBalance = Prisma.PluggyLinkGetPayload<{ include: ReturnType<typeof balanceInclude> }>;

function linkDto(link: LinkWithBalance, day: string): PluggyLinkDto {
  const { summary, issue, observedProviderUpdatedAt, bankBalance } = readPluggySyncStatus(link.lastResult);
  const bankRows = readReview(link.pendingReview, "bank");
  const reviewRows = link.bankAccountId ? bankRows : readReview(link.pendingReview, "card");
  return {
    id: link.id,
    itemId: link.itemId,
    providerAccountId: link.providerAccountId,
    name: link.name,
    last4: link.last4,
    bankAccountId: link.bankAccountId,
    creditCardId: link.creditCardId,
    autoSync: link.autoSync,
    autoImportCard: link.autoImportCard,
    importMode: resolvePluggyImportMode(link),
    importFrom: isoDay(link.importFrom),
    lastSyncedAt: link.lastSyncedAt?.toISOString() ?? null,
    lastAttemptAt: link.lastAttemptAt?.toISOString() ?? null,
    providerUpdatedAt: observedProviderUpdatedAt ?? link.providerUpdatedAt?.toISOString() ?? null,
    lastError: link.lastError,
    lastResult: link.lastSyncedAt && summary?.alreadyPresent !== undefined ? summary : null,
    lastSyncIssue: issue,
    pendingReview: reviewRows.length,
    oldReview: oldPluggyReview(reviewRows, day),
    initialReview: link.bankAccountId
      ? hasInitialBankReview(link.pendingReview)
      : cardInitialReviewedThrough(link.pendingReview) === null,
    cardSnapshot: link.creditCardId ? readPluggyCardSnapshot(link.cardSnapshot) : null,
    balanceComparison: link.bankAccount
      ? compareBankBalance({
          snapshot: bankBalance ?? null,
          local: { cents: link.bankAccount.balance.times(100).toNumber(), day },
          futureEntries: link.bankAccount._count.transactions > 0,
          pending: issue || link.lastError ? [] : bankRows,
        })
      : null,
  };
}

export async function listPluggyLinks(): Promise<Result<PluggyLinkDto[]>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  const day = pluggyToday();
  const links = await prisma.pluggyLink.findMany({
    where: {
      userId: user.id,
      OR: [
        { bankAccount: { is: { userId: user.id, archivedAt: null } } },
        { creditCard: { is: { userId: user.id, archivedAt: null } } },
      ],
    },
    orderBy: { createdAt: "asc" },
    include: balanceInclude(user.id, day),
  });
  return { ok: true, data: links.map((link) => linkDto(link, day)) };
}

export async function listPluggySources(): Promise<Result<PluggySourceOption[]>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  const t = await getTranslations("pluggy.errors");
  try {
    const connection = await getPluggyConnection(user.id);
    if (!connection) return { ok: false, error: t("configure") };
    const sources = await getPluggySources(connection);
    return {
      ok: true,
      data: sources.map((account) => ({
        id: account.id,
        itemId: account.itemId,
        name: pluggyAccountName(account),
        last4: pluggyAccountLast4(account),
        balance: account.balance,
        kind: account.type === "BANK" ? "BANK" : "CREDIT_CARD",
      })),
    };
  } catch (error) {
    return pluggyFailure(error, t("loadAccounts"));
  }
}

export async function createPluggyLink(input: CreatePluggyLinkInput): Promise<Result<PluggyLinkDto>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  const t = await getTranslations("pluggy.errors");
  const result = createInput.safeParse(input);
  if (!result.success) return { ok: false, error: t("invalidDestination") };
  const { providerAccountId, bankAccountId, creditCardId, newBankAccount, autoSync, importFrom } = result.data;
  if ([bankAccountId, creditCardId, newBankAccount].filter(Boolean).length !== 1) {
    return { ok: false, error: t("invalidDestination") };
  }

  const day = pluggyToday();
  const today = parseDay(day);
  const start = importFrom ? new Date(`${importFrom}T00:00:00.000Z`) : today;
  if (Number.isNaN(start.getTime()) || (importFrom && isoDay(start) !== importFrom) || start > today) {
    return { ok: false, error: t("checkPeriod") };
  }
  if (today.getTime() - start.getTime() > PLUGGY_MAX_DAYS * 86_400_000) {
    return { ok: false, error: t("periodTooLong") };
  }

  try {
    const connection = await getPluggyConnection(user.id);
    if (!connection) return { ok: false, error: t("configure") };
    const source = (await getPluggySources(connection)).find(({ id }) => id === providerAccountId);
    if (!source) return { ok: false, error: t("invalidSource") };
    if ((source.type === "CREDIT") !== Boolean(creditCardId)) return { ok: false, error: t("invalidDestination") };

    const last4 = pluggyAccountLast4(source);
    const bankBalance = providerBankBalance(source);
    const cardSnapshot = creditCardId
      ? await loadPluggyCardSnapshot(connection.apiKey, source, null).catch(() => undefined)
      : undefined;
    const link = await prisma.$transaction(
      async (tx) => {
        const settings = await tx.pluggySettings.findUnique({
          where: { userId: user.id, clientId: connection.clientId, itemIds: { has: source.itemId } },
          select: { userId: true },
        });
        if (!settings) return null;
        const destination = bankAccountId
          ? await tx.bankAccount.findUnique({ where: { id: bankAccountId, userId: user.id, archivedAt: null } })
          : creditCardId
            ? await tx.creditCard.findUnique({ where: { id: creditCardId, userId: user.id, archivedAt: null } })
            : null;
        if (!newBankAccount && !destination) return null;

        const account = newBankAccount
          ? await tx.bankAccount.create({
              data: {
                ...newBankAccount,
                userId: user.id,
                last4,
                type: source.subtype === "SAVINGS_ACCOUNT" ? "POUPANCA" : "CORRENTE",
              },
            })
          : null;
        return tx.pluggyLink.create({
          data: {
            userId: user.id,
            itemId: source.itemId,
            providerAccountId: source.id,
            name: pluggyAccountName(source),
            last4,
            bankAccountId: account?.id ?? bankAccountId,
            creditCardId,
            autoSync,
            importFrom: start,
            pendingReview: source.type === "BANK" ? { kind: "bank", rows: [], initial: true } : undefined,
            cardSnapshot,
            lastResult: bankBalance ? { bankBalance } : undefined,
          },
          include: balanceInclude(user.id, day),
        });
      },
      { isolationLevel: "Serializable" },
    );
    if (!link) return { ok: false, error: t("invalidDestination") };
    revalidatePath("/", "layout");
    return { ok: true, data: linkDto(link, day) };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") {
      return { ok: false, error: t("linkExists") };
    }
    return pluggyFailure(error, t("linkFailed"));
  }
}

export async function updatePluggyLink(input: z.input<typeof updateInput>): Promise<Result<PluggyLinkDto>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  const t = await getTranslations("pluggy.errors");
  const result = updateInput.safeParse(input);
  if (!result.success) return { ok: false, error: t("linkNotFound") };
  const { id, ...data } = result.data;
  const day = pluggyToday();
  try {
    const link = await prisma.pluggyLink.update({
      where: {
        id,
        userId: user.id,
        ...("autoImportCard" in data
          ? { creditCard: { is: { userId: user.id, archivedAt: null } } }
          : {
              OR: [
                { bankAccount: { is: { userId: user.id, archivedAt: null } } },
                { creditCard: { is: { userId: user.id, archivedAt: null } } },
              ],
            }),
      },
      data,
      include: balanceInclude(user.id, day),
    });
    revalidatePath("/", "layout");
    return { ok: true, data: linkDto(link, day) };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2025") {
      return { ok: false, error: t("linkNotFound") };
    }
    return { ok: false, error: t("linkFailed") };
  }
}

export async function removePluggyLink(id: string): Promise<Result<null>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  const t = await getTranslations("pluggy.errors");
  if (!recordId.safeParse(id).success) return { ok: false, error: t("linkNotFound") };
  try {
    await prisma.pluggyLink.deleteMany({ where: { id, userId: user.id } });
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch {
    return { ok: false, error: t("linkFailed") };
  }
}
