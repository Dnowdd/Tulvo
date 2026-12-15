"use server";

import { getTranslations } from "next-intl/server";
import { pluggyTransactions } from "@/lib/pluggy/client";
import { getPluggyConnection, pluggyAllowedUser, pluggyFailure, pluggyOff } from "@/lib/pluggy/connection";
import { pluggyHistoryDigest, pluggyHistoryRows, summarizePluggyHistory } from "@/lib/pluggy/history-preview";
import { findPluggySyncSource, readSyncProvider } from "@/lib/pluggy/sync-provider";
import { requestedPluggySyncRange } from "@/lib/pluggy/sync-range";
import { prisma } from "@/lib/prisma";

export async function previewPluggyHistory(input: { id: string; fromDay: string; toDay: string }) {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  const t = await getTranslations("pluggySync");
  const range = requestedPluggySyncRange(input?.fromDay, input?.toDay);
  if (!range) {
    const errors = await getTranslations("pluggy.errors");
    return { ok: false as const, error: errors("checkPeriod") };
  }
  if (typeof input.id !== "string" || !input.id || input.id.length > 255) {
    return { ok: false as const, error: t("unavailable") };
  }

  const scope = {
    id: input.id,
    userId: user.id,
    OR: [
      { bankAccount: { is: { userId: user.id, archivedAt: null } } },
      { creditCard: { is: { userId: user.id, archivedAt: null } } },
    ],
  };

  try {
    const link = await prisma.pluggyLink.findFirst({
      where: scope,
      select: {
        id: true,
        userId: true,
        itemId: true,
        providerAccountId: true,
        bankAccountId: true,
        creditCardId: true,
      },
    });
    if (!link) return { ok: false as const, error: t("unavailable") };
    const connection = await getPluggyConnection(user.id);
    if (!connection?.itemIds.includes(link.itemId)) return { ok: false as const, error: t("unavailable") };

    const [item, sources] = await readSyncProvider(connection.apiKey, link.itemId);
    if (item.status === "rejected") throw item.reason;
    if (item.value.issue === "reconnect") return { ok: false as const, error: t("reconnect") };
    if (sources.status === "rejected") throw sources.reason;
    if (!findPluggySyncSource(sources.value, link)) return { ok: false as const, error: t("unavailable") };

    const transactions = await pluggyTransactions(
      connection.apiKey,
      link.providerAccountId,
      range.firstDay,
      range.lastDay,
    );
    const current = await prisma.pluggyLink.findFirst({
      where: {
        ...scope,
        itemId: link.itemId,
        providerAccountId: link.providerAccountId,
        bankAccountId: link.bankAccountId,
        creditCardId: link.creditCardId,
        settings: { clientId: connection.clientId, itemIds: { has: link.itemId } },
      },
      select: { id: true },
    });
    if (!current) return { ok: false as const, error: t("reviewChanged") };

    const parsed = pluggyHistoryRows(link, transactions, range);
    return {
      ok: true as const,
      data: {
        ...summarizePluggyHistory(parsed),
        digest: pluggyHistoryDigest(link, range, parsed),
        partial: !item.value.complete,
      },
    };
  } catch (error) {
    return pluggyFailure(error, t("failed"));
  }
}
