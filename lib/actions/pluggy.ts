"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { decryptSecret, encryptSecret } from "@/lib/ai/crypto";
import { isoDay } from "@/lib/dates";
import { Prisma } from "@/lib/generated/prisma/client";
import { pluggyApiKey, pluggyTransactions } from "@/lib/pluggy/client";
import { PLUGGY_MAX_DAYS, PLUGGY_MAX_ITEMS, UUID_PATTERN } from "@/lib/pluggy/config";
import {
  getPluggyConnection,
  getPluggySources,
  pluggyAccountLast4,
  pluggyAccountName,
  pluggyAllowedUser,
  pluggyFailure,
  pluggyOff,
} from "@/lib/pluggy/connection";
import { pluggyStatementCsv, pluggyToday } from "@/lib/pluggy/statement";
import { signPluggyStatement } from "@/lib/pluggy/source-proof";
import { prisma } from "@/lib/prisma";
import { MAX_STATEMENT_BYTES, MAX_STATEMENT_ROWS } from "@/lib/statement-import-types";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface PluggyAccountOption {
  id: string;
  name: string;
  number: string;
  balance: number;
}

const DAY_MS = 86_400_000;
const pluggySettingsSelect = { clientId: true, clientSecretEncrypted: true, itemIds: true } as const;

export async function savePluggySettings(input: {
  clientId: string;
  clientSecret?: string;
  itemIds: string;
}): Promise<Result<{ accounts: number }>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  const t = await getTranslations("pluggy.errors");
  const clientId = input.clientId.trim();
  if (!UUID_PATTERN.test(clientId)) return { ok: false, error: t("invalidClientId") };
  const itemIds = [...new Set(input.itemIds.split(/[\s,;]+/).filter(Boolean))];
  if (!itemIds.length) return { ok: false, error: t("noItem") };
  if (itemIds.length > PLUGGY_MAX_ITEMS) return { ok: false, error: t("tooManyItems") };
  if (itemIds.some((id) => !UUID_PATTERN.test(id))) return { ok: false, error: t("invalidItemId") };

  const current = await prisma.pluggySettings.findUnique({ where: { userId: user.id }, select: pluggySettingsSelect });
  const typed = input.clientSecret?.trim();
  if (typed && typed.length > 500) return { ok: false, error: t("secretTooLong") };
  const secret =
    typed || (current && current.clientId === clientId ? decryptSecret(current.clientSecretEncrypted) : "");
  if (!secret) return { ok: false, error: t("noSecret") };

  let accounts: number;
  try {
    accounts = (await getPluggySources({ apiKey: await pluggyApiKey(clientId, secret), itemIds })).length;
  } catch (error) {
    return pluggyFailure(error, t("validateFailed"));
  }

  const clientSecretEncrypted =
    current && current.clientId === clientId && !typed ? current.clientSecretEncrypted : encryptSecret(secret);
  const data = { clientId, clientSecretEncrypted, itemIds };
  try {
    await prisma.$transaction(
      async (tx) => {
        const existing = await tx.pluggySettings.findUnique({
          where: { userId: user.id },
          select: pluggySettingsSelect,
        });
        if (
          existing?.clientSecretEncrypted !== current?.clientSecretEncrypted ||
          existing?.clientId !== current?.clientId ||
          (existing &&
            current &&
            (existing.itemIds.length !== current.itemIds.length ||
              existing.itemIds.some((id, index) => id !== current.itemIds[index])))
        )
          throw new Error();
        const resetProviderData =
          !existing ||
          existing.clientId !== clientId ||
          Boolean(typed) ||
          existing.itemIds.length !== itemIds.length ||
          itemIds.some((id, index) => id !== existing.itemIds[index]);
        await tx.pluggySettings.upsert({
          where: { userId: user.id },
          create: { userId: user.id, ...data },
          update: {
            ...data,
            ...(resetProviderData
              ? {
                  savingsSnapshot: Prisma.DbNull,
                  savingsCheckedAt: null,
                  connectionsSnapshot: Prisma.DbNull,
                  connectionsCheckedAt: null,
                  investmentPositionsSnapshot: Prisma.DbNull,
                  investmentPositionsCheckedAt: null,
                  loansSnapshot: Prisma.DbNull,
                  loansCheckedAt: null,
                  internationalSnapshot: Prisma.DbNull,
                  internationalCheckedAt: null,
                }
              : {}),
          },
        });
        await tx.pluggyLink.deleteMany({
          where:
            existing?.clientId === clientId ? { userId: user.id, itemId: { notIn: itemIds } } : { userId: user.id },
        });
        await tx.pluggySavingsLink.deleteMany({
          where:
            existing?.clientId === clientId ? { userId: user.id, itemId: { notIn: itemIds } } : { userId: user.id },
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return { ok: false, error: t("validateFailed") };
  }
  revalidatePath("/", "layout");
  return { ok: true, data: { accounts } };
}

export async function removePluggySettings(): Promise<Result<null>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  await prisma.pluggySettings.deleteMany({ where: { userId: user.id } });
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

export async function listPluggyAccounts(): Promise<Result<PluggyAccountOption[]>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  const t = await getTranslations("pluggy.errors");
  try {
    const connection = await getPluggyConnection(user.id);
    if (!connection) return { ok: false, error: t("configure") };
    const accounts = (await getPluggySources(connection)).filter((account) => account.type === "BANK");
    return {
      ok: true,
      data: accounts.map((account) => ({
        id: account.id,
        name: pluggyAccountName(account),
        number: pluggyAccountLast4(account) ?? "",
        balance: account.balance,
      })),
    };
  } catch (error) {
    return pluggyFailure(error, t("loadAccounts"));
  }
}

export async function fetchPluggyStatement(input: {
  accountId: string;
  from: string;
  to: string;
}): Promise<Result<{ csv: string; count: number; sourceProof: string }>> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  const t = await getTranslations("pluggy.errors");
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!input || !UUID_PATTERN.test(input.accountId)) return { ok: false, error: t("pickAccount") };
  const from = new Date(`${input.from}T00:00:00.000Z`);
  const to = new Date(`${input.to}T00:00:00.000Z`);
  if (
    !day.test(input.from) ||
    !day.test(input.to) ||
    Number.isNaN(from.getTime()) ||
    Number.isNaN(to.getTime()) ||
    isoDay(from) !== input.from ||
    isoDay(to) !== input.to ||
    input.from > input.to ||
    input.to > pluggyToday()
  ) {
    return { ok: false, error: t("checkPeriod") };
  }
  if ((to.getTime() - from.getTime()) / DAY_MS > PLUGGY_MAX_DAYS) {
    return { ok: false, error: t("periodTooLong") };
  }
  try {
    const connection = await getPluggyConnection(user.id);
    if (!connection) return { ok: false, error: t("configure") };
    const accounts = (await getPluggySources(connection)).filter((account) => account.type === "BANK");
    if (!accounts.some((account) => account.id === input.accountId)) {
      return { ok: false, error: t("notYours") };
    }
    const transactions = await pluggyTransactions(connection.apiKey, input.accountId, input.from, input.to);
    const statement = pluggyStatementCsv(transactions);
    if (statement.count > MAX_STATEMENT_ROWS || Buffer.byteLength(statement.csv) > MAX_STATEMENT_BYTES) {
      return { ok: false, error: t("tooManyRows") };
    }
    return { ok: true, data: { ...statement, sourceProof: signPluggyStatement(user.id, statement.csv) } };
  } catch (error) {
    return pluggyFailure(error, t("fetchFailed"));
  }
}
