"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { decryptSecret } from "@/lib/ai/crypto";
import { Prisma } from "@/lib/generated/prisma/client";
import { PluggyError, pluggyApiKey, pluggyGet } from "@/lib/pluggy/client";
import { UUID_PATTERN } from "@/lib/pluggy/config";
import { getPluggySources, pluggyAccountLast4, pluggyAllowedUser } from "@/lib/pluggy/connection";
import { normalizePluggyConnectionItem, readPluggyConnectionItem } from "@/lib/pluggy/connection-summary";
import { isSavingsRecord, readSavingsItems } from "@/lib/pluggy/savings";
import { fetchPluggySavingsInvestments } from "@/lib/pluggy/savings-data";
import { cardPendingReview, readReview } from "@/lib/pluggy/sync-review";
import { readPluggySyncStatus } from "@/lib/pluggy/sync-status";
import { prisma } from "@/lib/prisma";

type RenewalKind = "bank" | "card" | "savings";

export type PluggyRenewalLink = { id: string; name: string; kind: RenewalKind; currentName: string | null };
export type PluggyRenewalSource = { id: string; name: string; kind: RenewalKind; number: string | null };

export type PluggyRenewalError =
  | "invalidInput"
  | "unavailable"
  | "pendingReview"
  | "providerError"
  | "connectionNotReady"
  | "invalidMapping"
  | "changed";

type Failure = { ok: false; error: PluggyRenewalError };
type Preview =
  | { ok: true; data: { links: PluggyRenewalLink[]; sources: PluggyRenewalSource[]; institution: string | null } }
  | Failure;

const itemId = z.string().trim().regex(UUID_PATTERN).toLowerCase();
const sourceOrLinkId = z.string().min(1).max(160);
const previewInput = z.object({ oldItemId: itemId, newItemId: itemId });
const replacementInput = previewInput.extend({
  mappings: z.array(z.object({ linkId: sourceOrLinkId, sourceId: sourceOrLinkId })).max(500),
});

const settingsSelect = {
  clientId: true,
  clientSecretEncrypted: true,
  itemIds: true,
  connectionsSnapshot: true,
  savingsSnapshot: true,
  links: {
    select: {
      id: true,
      itemId: true,
      providerAccountId: true,
      name: true,
      last4: true,
      bankAccount: { select: { name: true, userId: true } },
      creditCard: { select: { name: true, userId: true } },
      pendingReview: true,
      lastResult: true,
      lastSyncedAt: true,
      providerUpdatedAt: true,
    },
    orderBy: { createdAt: "asc" },
  },
  savingsLinks: {
    select: {
      itemId: true,
      investmentId: true,
      investmentName: true,
      cofrinho: { select: { name: true, userId: true } },
    },
    orderBy: { investmentId: "asc" },
  },
} satisfies Prisma.PluggySettingsSelect;

type Settings = Prisma.PluggySettingsGetPayload<{ select: typeof settingsSelect }>;
type Source = PluggyRenewalSource & { last4: string | null };

function fail(error: PluggyRenewalError): Failure {
  return { ok: false, error };
}

function maskedName(value: unknown) {
  return typeof value === "string"
    ? value
        .replace(/[\p{Cc}\p{Cf}]/gu, " ")
        .replace(/\b\d(?:[\s.-]*\d){4,}\b/g, "••••")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120) || null
    : null;
}

function itemLinks(settings: Settings, oldItemId: string, userId: string) {
  const links: PluggyRenewalLink[] = [];
  for (const link of settings.links.filter(({ itemId }) => itemId.toLowerCase() === oldItemId)) {
    const destination = link.bankAccount ?? link.creditCard;
    if (!destination || destination.userId !== userId || Boolean(link.bankAccount && link.creditCard)) {
      return fail("unavailable");
    }
    if (readReview(link.pendingReview, "bank").length || readReview(link.pendingReview, "card").length) {
      return fail("pendingReview");
    }
    links.push({
      id: link.id,
      name: destination.name,
      kind: link.bankAccount ? "bank" : "card",
      currentName: maskedName(link.name),
    });
  }
  for (const link of settings.savingsLinks.filter(({ itemId }) => itemId.toLowerCase() === oldItemId)) {
    if (link.cofrinho.userId !== userId) return fail("unavailable");
    links.push({
      id: link.investmentId,
      name: link.cofrinho.name,
      kind: "savings",
      currentName: maskedName(link.investmentName),
    });
  }
  return { ok: true as const, links };
}

function sameSettings(a: Settings, b: Settings) {
  return (
    a.clientId === b.clientId &&
    a.clientSecretEncrypted === b.clientSecretEncrypted &&
    a.itemIds.length === b.itemIds.length &&
    a.itemIds.every((id, index) => id === b.itemIds[index])
  );
}

async function loadReplacement(userId: string, { oldItemId, newItemId }: z.output<typeof previewInput>) {
  if (oldItemId === newItemId) return fail("invalidInput");
  const settings = await prisma.pluggySettings.findUnique({ where: { userId }, select: settingsSelect });
  if (
    !settings ||
    !settings.itemIds.some((id) => id.toLowerCase() === oldItemId) ||
    settings.itemIds.some((id) => id.toLowerCase() === newItemId)
  ) {
    return fail("unavailable");
  }
  const local = itemLinks(settings, oldItemId, userId);
  if (!local.ok) return local;

  const apiKey = await pluggyApiKey(settings.clientId, decryptSecret(settings.clientSecretEncrypted));
  const item = await pluggyGet<unknown>(`/items/${encodeURIComponent(newItemId)}`, apiKey).catch((error: unknown) => {
    if (error instanceof PluggyError && [403, 404].includes(error.status)) return null;
    throw error;
  });
  if (!isSavingsRecord(item) || typeof item.id !== "string" || item.id.toLowerCase() !== newItemId) {
    return fail("connectionNotReady");
  }
  const diagnostic = normalizePluggyConnectionItem({ id: newItemId, item: { status: "fulfilled", value: item } });
  if (diagnostic.status !== "ready") return fail("connectionNotReady");

  const [accounts, investments] = await Promise.all([
    local.links.some(({ kind }) => kind !== "savings") ? getPluggySources({ apiKey, itemIds: [newItemId] }) : [],
    local.links.some(({ kind }) => kind === "savings") ? fetchPluggySavingsInvestments(apiKey, newItemId) : [],
  ]);
  const occupied = new Set(
    settings.links.filter(({ itemId }) => itemId.toLowerCase() !== oldItemId).map((link) => link.providerAccountId),
  );
  const sources: Source[] = accounts.flatMap((account) => {
    if (!UUID_PATTERN.test(account.id) || occupied.has(account.id)) return [];
    const last4 = typeof account.number === "string" ? pluggyAccountLast4(account) : null;
    return [
      {
        id: account.id,
        name: maskedName(account.marketingName) ?? maskedName(account.name) ?? `•••• ${last4 ?? account.id.slice(-4)}`,
        kind: account.type === "BANK" ? "bank" : "card",
        last4,
        number: last4 ? `•••• ${last4}` : null,
      },
    ];
  });
  for (const investment of investments) {
    sources.push({
      id: investment.id,
      name: maskedName(investment.name) ?? `•••• ${investment.id.slice(-4)}`,
      kind: "savings",
      last4: null,
      number: null,
    });
  }
  if (new Set(sources.map(({ id }) => id)).size !== sources.length) return fail("providerError");
  return { ...local, settings, diagnostic, sources, investments };
}

export async function previewPluggyRenewal(input: z.input<typeof previewInput>): Promise<Preview> {
  const user = await pluggyAllowedUser();
  if (!user) return fail("unavailable");
  const parsed = previewInput.safeParse(input);
  if (!parsed.success) return fail("invalidInput");
  try {
    const result = await loadReplacement(user.id, parsed.data);
    if (!result.ok) return result;
    return {
      ok: true,
      data: {
        institution: result.diagnostic.institution,
        links: result.links,
        sources: result.sources.map(({ id, name, kind, number }) => ({ id, name, kind, number })),
      },
    };
  } catch {
    return fail("providerError");
  }
}

export async function replacePluggyConnection(
  input: z.input<typeof replacementInput>,
): Promise<{ ok: true } | Failure> {
  const user = await pluggyAllowedUser();
  if (!user) return fail("unavailable");
  const parsed = replacementInput.safeParse(input);
  if (!parsed.success) return fail("invalidInput");
  const { oldItemId, newItemId, mappings } = parsed.data;
  try {
    const result = await loadReplacement(user.id, parsed.data);
    if (!result.ok) return result;
    const { settings, diagnostic, investments } = result;
    const sourceById = new Map(result.sources.map((source) => [source.id, source]));
    const sourcesByLink = new Map(mappings.map(({ linkId, sourceId }) => [linkId, sourceById.get(sourceId)]));
    const linkIdBySource = new Map(mappings.map(({ linkId, sourceId }) => [sourceId, linkId]));
    if (sourcesByLink.size !== mappings.length || linkIdBySource.size !== mappings.length) {
      return fail("invalidMapping");
    }

    const replaced = await prisma.$transaction(
      async (tx) => {
        const current = await tx.pluggySettings.findUnique({ where: { userId: user.id }, select: settingsSelect });
        if (!current || !sameSettings(settings, current)) return fail("changed");
        const local = itemLinks(current, oldItemId, user.id);
        if (!local.ok) return local;
        if (
          local.links.length !== mappings.length ||
          local.links.some(({ id, kind }) => sourcesByLink.get(id)?.kind !== kind) ||
          current.links.some((link) => {
            const owner = linkIdBySource.get(link.providerAccountId);
            return owner && owner !== link.id;
          })
        ) {
          return fail("invalidMapping");
        }

        for (const link of current.links.filter(({ itemId }) => itemId.toLowerCase() === oldItemId)) {
          const source = sourcesByLink.get(link.id)!;
          const { windowAnchorAt } = readPluggySyncStatus(link.lastResult);
          const card = source.kind === "card";
          await tx.pluggyLink.update({
            where: { id: link.id, userId: user.id, itemId: link.itemId },
            data: {
              itemId: newItemId,
              providerAccountId: source.id,
              name: source.name,
              last4: source.last4,
              providerUpdatedAt: null,
              lastError: null,
              lastAttemptAt: null,
              cardSnapshot: Prisma.DbNull,
              billReconciliationSnapshot: Prisma.DbNull,
              billReconciliationCheckedAt: null,
              lastResult: {
                windowAnchorAt:
                  windowAnchorAt === undefined
                    ? ((link.providerUpdatedAt ?? link.lastSyncedAt)?.toISOString() ?? null)
                    : windowAnchorAt,
              },
              pendingReview: card ? cardPendingReview([], null) : { kind: "bank", rows: [], initial: true },
            },
          });
        }
        for (const link of current.savingsLinks.filter(({ itemId }) => itemId.toLowerCase() === oldItemId)) {
          const source = sourcesByLink.get(link.investmentId)!;
          await tx.pluggySavingsLink.update({
            where: {
              userId_itemId_investmentId: { userId: user.id, itemId: link.itemId, investmentId: link.investmentId },
            },
            data: { itemId: newItemId, investmentId: source.id, investmentName: source.name },
          });
        }

        const otherIds = current.itemIds.filter((id) => id.toLowerCase() !== oldItemId);
        const checkedAt = new Date().toISOString();
        const cachedItems =
          isSavingsRecord(current.connectionsSnapshot) && Array.isArray(current.connectionsSnapshot.items)
            ? current.connectionsSnapshot.items.flatMap((entry) => {
                const cached = readPluggyConnectionItem(entry);
                return cached && otherIds.some((id) => id.toLowerCase() === cached.id) ? [cached] : [];
              })
            : [];
        const savings = readSavingsItems(current.savingsSnapshot, current.clientId, otherIds);
        await tx.pluggySettings.update({
          where: { userId: user.id },
          data: {
            itemIds: [...new Set(current.itemIds.map((id) => (id.toLowerCase() === oldItemId ? newItemId : id)))],
            connectionsSnapshot: { items: [...cachedItems, diagnostic], checkedAt },
            connectionsCheckedAt: null,
            investmentPositionsSnapshot: Prisma.DbNull,
            investmentPositionsCheckedAt: null,
            loansSnapshot: Prisma.DbNull,
            loansCheckedAt: null,
            internationalSnapshot: Prisma.DbNull,
            internationalCheckedAt: null,
            savingsSnapshot: {
              clientId: current.clientId,
              items: investments.length
                ? [
                    ...savings,
                    {
                      itemId: newItemId,
                      checkedAt,
                      reserves: null,
                      investments: { fetchedAt: checkedAt, entries: investments },
                    },
                  ]
                : savings,
            },
            savingsCheckedAt: null,
          },
        });
        return { ok: true as const };
      },
      { isolationLevel: "Serializable", timeout: 15_000 },
    );
    if (replaced.ok) revalidatePath("/", "layout");
    return replaced;
  } catch (error) {
    if (isSavingsRecord(error) && ["P2002", "P2025", "P2034"].includes(String(error.code))) return fail("changed");
    return fail("providerError");
  }
}
