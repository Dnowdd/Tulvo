"use server";

import { getTranslations } from "next-intl/server";
import { decryptSecret } from "@/lib/ai/crypto";
import { PluggyError, pluggyApiKey } from "@/lib/pluggy/client";
import { pluggyAllowedUser } from "@/lib/pluggy/connection";
import { pluggyInvoiceCache } from "@/lib/pluggy/invoice-evidence";
import { fetchPluggyInvoiceEvidence } from "@/lib/pluggy/invoice-provider";
import { mergePendingCardHistory } from "@/lib/pluggy/pending-card";
import { findPluggySyncSource, readSyncProvider } from "@/lib/pluggy/sync-provider";
import { prisma } from "@/lib/prisma";

const REFRESH_INTERVAL_MS = 60_000;
const EVIDENCE_TIMEOUT_MS = 30_000;

type RefreshResult =
  { ok: true; data: { fetchedAt: string; complete: boolean } } | { ok: false; error: string; retryAt?: string };

export async function refreshPluggyInvoiceData(input: { cardId: string }): Promise<RefreshResult> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations("pluggyInvoices.errors");
  const cardId = input?.cardId;
  const failure = (key: "unavailable" | "reconnect" | "fetchFailed"): RefreshResult => ({ ok: false, error: t(key) });
  if (!user || typeof cardId !== "string" || !/^[\w-]{1,100}$/.test(cardId)) return failure("unavailable");

  try {
    const owner = {
      userId: user.id,
      creditCardId: cardId,
      bankAccountId: null,
      creditCard: { userId: user.id, archivedAt: null },
    };
    const link = await prisma.pluggyLink.findFirst({
      where: owner,
      select: {
        id: true,
        itemId: true,
        providerAccountId: true,
        bankAccountId: true,
        creditCardId: true,
        settings: { select: { clientId: true, clientSecretEncrypted: true, itemIds: true } },
      },
    });
    if (!link?.settings.itemIds.includes(link.itemId)) return failure("unavailable");

    const { settings, itemId, providerAccountId } = link;
    const scope = {
      ...owner,
      id: link.id,
      itemId,
      providerAccountId,
      settings: {
        clientId: settings.clientId,
        clientSecretEncrypted: settings.clientSecretEncrypted,
        itemIds: { has: itemId },
      },
    };
    const checkedAt = new Date();
    const attempt = await prisma.pluggyLink.updateMany({
      where: {
        ...scope,
        OR: [
          { billReconciliationCheckedAt: null },
          { billReconciliationCheckedAt: { lte: new Date(checkedAt.getTime() - REFRESH_INTERVAL_MS) } },
        ],
      },
      data: { billReconciliationCheckedAt: checkedAt },
    });
    if (!attempt.count) {
      const current = await prisma.pluggyLink.findFirst({
        where: scope,
        select: { billReconciliationCheckedAt: true },
      });
      if (!current?.billReconciliationCheckedAt) return failure("unavailable");
      return {
        ok: false,
        error: t("busy"),
        retryAt: new Date(current.billReconciliationCheckedAt.getTime() + REFRESH_INTERVAL_MS).toISOString(),
      };
    }

    const apiKey = await pluggyApiKey(settings.clientId, decryptSecret(settings.clientSecretEncrypted));
    const [item, sources] = await readSyncProvider(apiKey, itemId);
    if (item.status === "rejected") throw item.reason;
    if (item.value.issue === "reconnect") return failure("reconnect");
    if (sources.status === "rejected") throw sources.reason;
    if (!findPluggySyncSource(sources.value, link)) return failure("unavailable");

    const evidence = await fetchPluggyInvoiceEvidence(
      apiKey,
      providerAccountId,
      AbortSignal.timeout(EVIDENCE_TIMEOUT_MS),
      item.value.complete,
    );
    const publicationScope = { ...scope, billReconciliationCheckedAt: checkedAt };
    const current = await prisma.pluggyLink.findFirst({
      where: publicationScope,
      select: { billReconciliationSnapshot: true },
    });
    if (!current) return failure("unavailable");
    const providerScope = { itemId, providerAccountId };
    const authorizationHistory = mergePendingCardHistory(evidence, current.billReconciliationSnapshot, providerScope);
    const saved = await prisma.pluggyLink.updateMany({
      where: publicationScope,
      data: { billReconciliationSnapshot: { ...pluggyInvoiceCache(providerScope, evidence), authorizationHistory } },
    });
    return saved.count
      ? { ok: true, data: { fetchedAt: evidence.collectedAt, complete: evidence.complete } }
      : failure("unavailable");
  } catch (error) {
    return failure(error instanceof PluggyError && error.code === "credentials" ? "reconnect" : "fetchFailed");
  }
}
