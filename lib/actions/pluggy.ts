"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { decryptSecret, encryptSecret } from "@/lib/ai/crypto";
import { todayIso } from "@/lib/dates";
import { isDemoEmail } from "@/lib/demo-config";
import { PluggyError, pluggyAccounts, pluggyApiKey, pluggyTransactions } from "@/lib/pluggy/client";
import { PLUGGY_MAX_DAYS, PLUGGY_MAX_ITEMS, UUID_PATTERN, pluggyEnabled } from "@/lib/pluggy/config";
import { pluggyStatementCsv } from "@/lib/pluggy/statement";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { MAX_STATEMENT_ROWS } from "@/lib/statement-import-types";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface PluggyAccountOption {
  id: string;
  name: string;
  number: string;
  balance: number;
}

const DAY_MS = 86_400_000;
async function off() {
  const t = await getTranslations("pluggy.errors");
  return { ok: false as const, error: t("off") };
}

async function failure(error: unknown, fallback: string) {
  const t = await getTranslations("pluggy.errors.api");
  return { ok: false as const, error: error instanceof PluggyError ? t(error.code) : fallback };
}

async function allowedUser() {
  const user = await requireUser();
  if (!pluggyEnabled() || isDemoEmail(user.email)) return null;
  return user;
}

async function session(userId: string) {
  const settings = await prisma.pluggySettings.findUnique({ where: { userId } });
  if (!settings) return null;
  const apiKey = await pluggyApiKey(settings.clientId, decryptSecret(settings.clientSecretEncrypted));
  return { apiKey, itemIds: settings.itemIds };
}

async function bankAccounts(apiKey: string, itemIds: string[]) {
  const lists = await Promise.all(itemIds.map((itemId) => pluggyAccounts(apiKey, itemId)));
  return lists.flat().filter((account) => account.type === "BANK");
}

export async function savePluggySettings(input: {
  clientId: string;
  clientSecret?: string;
  itemIds: string;
}): Promise<Result<{ accounts: number }>> {
  const user = await allowedUser();
  if (!user) return off();
  const t = await getTranslations("pluggy.errors");
  const clientId = input.clientId.trim();
  if (!UUID_PATTERN.test(clientId)) return { ok: false, error: t("invalidClientId") };
  const itemIds = [...new Set(input.itemIds.split(/[\s,;]+/).filter(Boolean))];
  if (!itemIds.length) return { ok: false, error: t("noItem") };
  if (itemIds.length > PLUGGY_MAX_ITEMS) return { ok: false, error: t("tooManyItems") };
  if (itemIds.some((id) => !UUID_PATTERN.test(id))) return { ok: false, error: t("invalidItemId") };

  const current = await prisma.pluggySettings.findUnique({ where: { userId: user.id } });
  const typed = input.clientSecret?.trim();
  if (typed && typed.length > 500) return { ok: false, error: t("secretTooLong") };
  const secret =
    typed || (current && current.clientId === clientId ? decryptSecret(current.clientSecretEncrypted) : "");
  if (!secret) return { ok: false, error: t("noSecret") };

  let accounts: number;
  try {
    accounts = (await bankAccounts(await pluggyApiKey(clientId, secret), itemIds)).length;
  } catch (error) {
    return failure(error, t("validateFailed"));
  }

  const data = { clientId, clientSecretEncrypted: encryptSecret(secret), itemIds };
  await prisma.pluggySettings.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...data },
    update: data,
  });
  revalidatePath("/", "layout");
  return { ok: true, data: { accounts } };
}

export async function removePluggySettings(): Promise<Result<null>> {
  const user = await requireUser();
  await prisma.pluggySettings.deleteMany({ where: { userId: user.id } });
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

export async function listPluggyAccounts(): Promise<Result<PluggyAccountOption[]>> {
  const user = await allowedUser();
  if (!user) return off();
  const t = await getTranslations("pluggy.errors");
  try {
    const connection = await session(user.id);
    if (!connection) return { ok: false, error: t("configure") };
    const accounts = await bankAccounts(connection.apiKey, connection.itemIds);
    return {
      ok: true,
      data: accounts.map((account) => ({
        id: account.id,
        name: account.marketingName || account.name,
        number: account.number,
        balance: account.balance,
      })),
    };
  } catch (error) {
    return failure(error, t("loadAccounts"));
  }
}

export async function fetchPluggyStatement(input: {
  accountId: string;
  from: string;
  to: string;
}): Promise<Result<{ csv: string; count: number }>> {
  const user = await allowedUser();
  if (!user) return off();
  const t = await getTranslations("pluggy.errors");
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!UUID_PATTERN.test(input.accountId)) return { ok: false, error: t("pickAccount") };
  if (!day.test(input.from) || !day.test(input.to) || input.from > input.to || input.to > todayIso()) {
    return { ok: false, error: t("checkPeriod") };
  }
  if ((Date.parse(input.to) - Date.parse(input.from)) / DAY_MS > PLUGGY_MAX_DAYS) {
    return { ok: false, error: t("periodTooLong") };
  }
  try {
    const connection = await session(user.id);
    if (!connection) return { ok: false, error: t("configure") };
    const accounts = await bankAccounts(connection.apiKey, connection.itemIds);
    if (!accounts.some((account) => account.id === input.accountId)) {
      return { ok: false, error: t("notYours") };
    }
    const transactions = await pluggyTransactions(connection.apiKey, input.accountId, input.from, input.to);
    const statement = pluggyStatementCsv(transactions);
    if (statement.count > MAX_STATEMENT_ROWS) {
      return { ok: false, error: t("tooManyRows") };
    }
    return { ok: true, data: statement };
  } catch (error) {
    return failure(error, t("fetchFailed"));
  }
}
