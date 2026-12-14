import "server-only";

import { getTranslations } from "next-intl/server";
import { decryptSecret } from "@/lib/ai/crypto";
import { isDemoEmail } from "@/lib/demo-config";
import { PluggyError, pluggyAccounts, pluggyApiKey, type PluggyAccount } from "@/lib/pluggy/client";
import { pluggyEnabled } from "@/lib/pluggy/config";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export async function pluggyAllowedUser() {
  const user = await requireUser();
  return pluggyEnabled() && !isDemoEmail(user.email) ? user : null;
}

export async function getPluggyConnection(userId: string) {
  const settings = await prisma.pluggySettings.findUnique({
    where: { userId },
    select: { clientId: true, clientSecretEncrypted: true, itemIds: true },
  });
  if (!settings) return null;
  const apiKey = await pluggyApiKey(settings.clientId, decryptSecret(settings.clientSecretEncrypted));
  return { apiKey, itemIds: settings.itemIds, clientId: settings.clientId };
}

export async function getPluggyAccounts(connection: { apiKey: string; itemIds: string[] }) {
  const lists = await Promise.all(
    connection.itemIds.map(async (itemId) => {
      const accounts = await pluggyAccounts(connection.apiKey, itemId);
      return accounts
        .filter((account) => account.itemId.toLowerCase() === itemId.toLowerCase())
        .map((account) => ({ ...account, itemId }));
    }),
  );
  return lists.flat();
}

export async function getPluggySources(connection: { apiKey: string; itemIds: string[] }) {
  return (await getPluggyAccounts(connection)).filter(
    (account) =>
      account.currencyCode === "BRL" &&
      (account.type === "BANK" || (account.type === "CREDIT" && account.subtype === "CREDIT_CARD")),
  );
}

export async function pluggyOff() {
  const t = await getTranslations("pluggy.errors");
  return { ok: false as const, error: t("off") };
}

export async function pluggyFailure(error: unknown, fallback: string) {
  const t = await getTranslations("pluggy.errors.api");
  return { ok: false as const, error: error instanceof PluggyError ? t(error.code) : fallback };
}

export function pluggyAccountName(account: PluggyAccount) {
  return account.marketingName?.trim() || account.name.trim();
}

export function pluggyAccountLast4(account: PluggyAccount) {
  const digits = account.number?.replace(/\D/g, "");
  return digits && digits.length >= 4 ? digits.slice(-4) : null;
}
