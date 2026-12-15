"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { decryptSecret } from "@/lib/ai/crypto";
import { parseDay } from "@/lib/dates";
import { PluggyError, pluggyApiKey } from "@/lib/pluggy/client";
import { PLUGGY_MAX_ITEMS, UUID_PATTERN } from "@/lib/pluggy/config";
import { pluggyAllowedUser } from "@/lib/pluggy/connection";
import {
  normalizePluggyInvestmentPositions,
  readPluggyInvestmentPositions,
  type PluggyInvestmentItem,
} from "@/lib/pluggy/investment-positions";
import { fetchPluggyInvestmentRecordPages } from "@/lib/pluggy/savings-data";
import { prisma } from "@/lib/prisma";

const COOLDOWN_MS = 60_000;
const SOURCE_TIMEOUT_MS = 30_000;

type Result =
  | { ok: true; data: { checkedAt: string; updated: number; failed: number; partial: number } }
  | { ok: false; error: string; retryAt?: string };

function errorCode(error: unknown) {
  return error && typeof error === "object" && "code" in error ? error.code : null;
}

async function collectPositions(apiKey: string, itemId: string) {
  const rows: unknown[] = [];
  for await (const page of fetchPluggyInvestmentRecordPages(apiKey, itemId, AbortSignal.timeout(SOURCE_TIMEOUT_MS))) {
    if (page.length > 500) throw new Error("Investment result limit");
    rows.push(...page);
  }
  return normalizePluggyInvestmentPositions(rows, itemId, new Date());
}

export async function refreshPluggyInvestmentPositions(): Promise<Result> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations("pluggyPositions.errors");
  if (!user) return { ok: false, error: t("setup") };

  try {
    const settings = await prisma.pluggySettings.findUnique({
      where: { userId: user.id },
      select: { clientId: true, clientSecretEncrypted: true, itemIds: true },
    });
    if (!settings || !settings.itemIds.length || settings.itemIds.length > PLUGGY_MAX_ITEMS) {
      return { ok: false, error: t("setup") };
    }

    const itemIds = [
      ...new Map(settings.itemIds.filter((id) => UUID_PATTERN.test(id)).map((id) => [id.toLowerCase(), id])).values(),
    ];
    if (!itemIds.length) return { ok: false, error: t("setup") };

    const scope = {
      userId: user.id,
      clientId: settings.clientId,
      clientSecretEncrypted: settings.clientSecretEncrypted,
      itemIds: { equals: settings.itemIds },
    };
    const checkedAt = new Date();
    const [claim] = await prisma.pluggySettings.updateManyAndReturn({
      where: {
        ...scope,
        OR: [
          { investmentPositionsCheckedAt: null },
          { investmentPositionsCheckedAt: { lte: new Date(checkedAt.getTime() - COOLDOWN_MS) } },
        ],
      },
      data: { investmentPositionsCheckedAt: checkedAt },
      select: { investmentPositionsSnapshot: true },
    });
    if (!claim) {
      const current = await prisma.pluggySettings.findFirst({
        where: scope,
        select: { investmentPositionsCheckedAt: true },
      });
      return current?.investmentPositionsCheckedAt
        ? {
            ok: false,
            error: t("busy"),
            retryAt: new Date(current.investmentPositionsCheckedAt.getTime() + COOLDOWN_MS).toISOString(),
          }
        : { ok: false, error: t("setup") };
    }

    const prior = readPluggyInvestmentPositions(claim.investmentPositionsSnapshot, settings.clientId, itemIds);
    const earlier = new Map(prior.items.map((item) => [item.itemId, item]));
    const apiKey = pluggyApiKey(settings.clientId, decryptSecret(settings.clientSecretEncrypted));
    const reports = await Promise.allSettled(itemIds.map(async (itemId) => collectPositions(await apiKey, itemId)));
    const items: PluggyInvestmentItem[] = itemIds.map((itemId, index) => {
      const report = reports[index];
      if (report.status === "fulfilled") return report.value;
      const previous = earlier.get(itemId);
      return {
        itemId,
        collectedAt: previous?.collectedAt ?? null,
        status: "failed",
        positions: previous?.positions ?? [],
      };
    });
    const fresh = new Map(
      reports
        .flatMap((report) => (report.status === "fulfilled" ? report.value.positions : []))
        .map((row) => [row.id, row]),
    );
    const failed = reports.filter((report) => report.status === "rejected").length;
    const partial = items.filter(({ status }) => status === "partial").length;
    const statusTime = checkedAt.toISOString();

    for (let attempt = 0; ; attempt++) {
      try {
        const updated = await prisma.$transaction(
          async (tx) => {
            const stored = await tx.pluggySettings.updateMany({
              where: { ...scope, investmentPositionsCheckedAt: checkedAt },
              data: { investmentPositionsSnapshot: { clientId: settings.clientId, checkedAt: statusTime, items } },
            });
            if (!stored.count) return null;
            if (!fresh.size) return 0;

            const links = await tx.pluggyInvestmentLink.findMany({
              where: {
                userId: user.id,
                clientId: settings.clientId,
                itemId: { in: itemIds },
                investmentId: { in: [...fresh.keys()] },
                holding: { is: { userId: user.id, archivedAt: null } },
              },
              select: { holdingId: true, itemId: true, investmentId: true },
            });

            for (const link of links) {
              const position = fresh.get(link.investmentId);
              if (!position || position.itemId !== link.itemId) continue;
              const date = parseDay(position.valueDay);
              const observedAt = new Date(position.observedAt);
              const value = (position.balanceCents / 100).toFixed(2);
              const matching = {
                ...link,
                userId: user.id,
                clientId: settings.clientId,
                holding: { is: { userId: user.id, archivedAt: null } },
              };
              await tx.pluggyInvestmentLink.updateMany({
                where: {
                  ...matching,
                  OR: [
                    { bankDay: null },
                    { bankDay: { lt: date } },
                    { bankDay: date, bankObservedAt: { lte: observedAt } },
                    { bankDay: date, bankObservedAt: null },
                  ],
                },
                data: {
                  investmentName: position.name,
                  bankValue: value,
                  bankDay: date,
                  bankObservedAt: observedAt,
                },
              });
              const key = { ...link, date };
              await tx.pluggyInvestmentValuation.upsert({
                where: { holdingId_itemId_investmentId_date: key },
                create: { ...key, value },
                update: { value },
              });
            }
            return links.length;
          },
          { isolationLevel: "Serializable", timeout: 20_000 },
        );

        if (updated === null) return { ok: false, error: t("setup") };
        revalidatePath("/investimentos");
        revalidatePath("/");
        if (failed === reports.length) {
          const revoked = reports.some(
            (report) =>
              report.status === "rejected" &&
              report.reason instanceof PluggyError &&
              report.reason.code === "credentials",
          );
          return { ok: false, error: t(revoked ? "reconnect" : "refresh") };
        }
        return { ok: true, data: { checkedAt: statusTime, updated, failed, partial } };
      } catch (error) {
        if (attempt === 2 || (errorCode(error) !== "P2034" && errorCode(error) !== "P2002")) throw error;
      }
    }
  } catch (error) {
    return {
      ok: false,
      error: t(error instanceof PluggyError && error.code === "credentials" ? "reconnect" : "refresh"),
    };
  }
}
