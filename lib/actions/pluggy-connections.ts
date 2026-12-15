"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import type { Prisma } from "@/lib/generated/prisma/client";
import { PLUGGY_MAX_ITEMS, UUID_PATTERN } from "@/lib/pluggy/config";
import { getPluggyConnection, pluggyAllowedUser, pluggyFailure, pluggyOff } from "@/lib/pluggy/connection";
import {
  normalizePluggyConnectionItem,
  pluggyConsentStatus,
  readPluggyConnectionItem,
  type PluggyConnectionItem,
} from "@/lib/pluggy/connection-summary";
import { fetchPluggyConnectionReports } from "@/lib/pluggy/connections-provider";
import { prisma } from "@/lib/prisma";

const THROTTLE_MS = 30_000;
const DIAGNOSTIC_CONCURRENCY = 2;

export type PluggyConnectionLinkDto = {
  id: string;
  kind: "bank" | "card";
  destinationId: string;
  name: string;
  last4: string | null;
  lastSyncedAt: string | null;
};

export type PluggyConnectionsDto = {
  enabled: boolean;
  configured: boolean;
  checkedAt: string | null;
  items: (PluggyConnectionItem & ReturnType<typeof pluggyConsentStatus> & { links: PluggyConnectionLinkDto[] })[];
};

type Result = { ok: true; data: PluggyConnectionsDto } | { ok: false; error: string };

function diagnosticsSettingsFields(userId: string) {
  return {
    itemIds: true,
    connectionsSnapshot: true,
    links: {
      where: {
        userId,
        OR: [
          { bankAccount: { is: { userId, archivedAt: null } } },
          { creditCard: { is: { userId, archivedAt: null } } },
        ],
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        itemId: true,
        last4: true,
        lastSyncedAt: true,
        lastAttemptAt: true,
        lastResult: true,
        bankAccount: { select: { id: true, bank: true, name: true } },
        creditCard: { select: { id: true, name: true } },
      },
    },
  } satisfies Prisma.PluggySettingsSelect;
}

type DiagnosticsSettings = Prisma.PluggySettingsGetPayload<{ select: ReturnType<typeof diagnosticsSettingsFields> }>;

function configuredItemIds(settings: DiagnosticsSettings | null) {
  return [...new Set(settings?.itemIds.filter((id) => UUID_PATTERN.test(id)).map((id) => id.toLowerCase()))].slice(
    0,
    PLUGGY_MAX_ITEMS,
  );
}

function readSnapshot(value: unknown) {
  const snapshot =
    value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const items = new Map<string, PluggyConnectionItem>();
  if (Array.isArray(snapshot.items)) {
    for (const entry of snapshot.items.slice(0, PLUGGY_MAX_ITEMS)) {
      const item = readPluggyConnectionItem(entry);
      if (item) items.set(item.id, item);
    }
  }
  const checkedAt = typeof snapshot.checkedAt === "string" ? new Date(snapshot.checkedAt).toJSON() : null;
  return { items, checkedAt };
}

function itemLinks(settings: DiagnosticsSettings | null, itemId: string) {
  return settings?.links.filter((link) => link.itemId.toLowerCase() === itemId.toLowerCase()) ?? [];
}

function localInstitution(links: DiagnosticsSettings["links"]) {
  return links.find((link) => link.bankAccount?.bank.trim())?.bankAccount?.bank ?? null;
}

function connectionLinkDto(link: DiagnosticsSettings["links"][number]): PluggyConnectionLinkDto[] {
  const destination = link.bankAccount ?? link.creditCard;
  return destination
    ? [
        {
          id: link.id,
          kind: link.bankAccount ? "bank" : "card",
          destinationId: destination.id,
          name: destination.name,
          last4: link.last4 && /^\d{4}$/.test(link.last4) ? link.last4 : null,
          lastSyncedAt: link.lastSyncedAt?.toISOString() ?? null,
        },
      ]
    : [];
}

function connectionsDto(enabled: boolean, settings: DiagnosticsSettings | null): PluggyConnectionsDto {
  const itemIds = configuredItemIds(settings);
  const cached = readSnapshot(settings?.connectionsSnapshot);
  const now = new Date();
  return {
    enabled,
    configured: itemIds.length > 0,
    checkedAt: itemIds.some((id) => cached.items.has(id)) ? cached.checkedAt : null,
    items: itemIds.map((id) => {
      const links = itemLinks(settings, id);
      const item =
        cached.items.get(id) ??
        normalizePluggyConnectionItem({
          id,
          fallbackInstitution: localInstitution(links),
        });
      const consent = pluggyConsentStatus(item.consentExpiresAt, now);
      const status = consent.consentState === "expired" ? "reconnect" : item.status;
      return { ...item, ...consent, status, links: links.flatMap(connectionLinkDto) };
    }),
  };
}

async function readConnections(userId: string) {
  return connectionsDto(
    true,
    await prisma.pluggySettings.findUnique({
      where: { userId },
      select: diagnosticsSettingsFields(userId),
    }),
  );
}

export async function loadPluggyConnections(): Promise<Result> {
  const user = await pluggyAllowedUser();
  if (!user) return { ok: true, data: connectionsDto(false, null) };
  try {
    return { ok: true, data: await readConnections(user.id) };
  } catch {
    const t = await getTranslations("pluggyConnections.errors");
    return { ok: false, error: t("load") };
  }
}

export async function refreshPluggyConnections(): Promise<Result> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  const t = await getTranslations("pluggyConnections.errors");
  const setupT = await getTranslations("pluggy.errors");
  try {
    const settings = await prisma.pluggySettings.findUnique({
      where: { userId: user.id },
      select: { ...diagnosticsSettingsFields(user.id), clientId: true, clientSecretEncrypted: true },
    });
    const itemIds = configuredItemIds(settings);
    if (!settings || !itemIds.length) return { ok: false, error: setupT("configure") };

    const scope = {
      userId: user.id,
      clientId: settings.clientId,
      clientSecretEncrypted: settings.clientSecretEncrypted,
      itemIds: { equals: settings.itemIds },
    };
    const attemptAt = new Date();
    const claim = await prisma.pluggySettings.updateMany({
      where: {
        ...scope,
        OR: [
          { connectionsCheckedAt: null },
          { connectionsCheckedAt: { lte: new Date(attemptAt.getTime() - THROTTLE_MS) } },
        ],
      },
      data: { connectionsCheckedAt: attemptAt },
    });
    if (!claim.count) {
      const current = await prisma.pluggySettings.findFirst({ where: scope, select: { userId: true } });
      return { ok: false, error: t(current ? "busy" : "changed") };
    }

    const connection = await getPluggyConnection(user.id);
    if (
      !connection ||
      connection.clientId !== settings.clientId ||
      connection.itemIds.length !== settings.itemIds.length ||
      connection.itemIds.some((id, index) => id !== settings.itemIds[index])
    ) {
      return { ok: false, error: t("changed") };
    }
    const previous = readSnapshot(settings.connectionsSnapshot).items;
    const items: PluggyConnectionItem[] = [];
    const renewedItems = new Set<string>();
    for (let index = 0; index < itemIds.length; index += DIAGNOSTIC_CONCURRENCY) {
      const batch = await Promise.all(
        itemIds.slice(index, index + DIAGNOSTIC_CONCURRENCY).map(async (id) => {
          const report = await fetchPluggyConnectionReports(connection.apiKey, id);
          if (
            report.accounts.status === "fulfilled" &&
            normalizePluggyConnectionItem({ id, item: report.item }).status === "ready"
          )
            renewedItems.add(id);
          return normalizePluggyConnectionItem({
            ...report,
            fallbackInstitution: localInstitution(itemLinks(settings, id)) ?? previous.get(id)?.institution,
          });
        }),
      );
      items.push(...batch);
    }
    const saved = await prisma.$transaction(async (tx) => {
      const saved = await tx.pluggySettings.updateMany({
        where: { ...scope, connectionsCheckedAt: attemptAt },
        data: { connectionsSnapshot: { items, checkedAt: new Date().toISOString() } },
      });
      if (!saved.count) return false;
      for (const { id, itemId, lastAttemptAt, lastResult } of settings.links) {
        if (
          !renewedItems.has(itemId.toLowerCase()) ||
          !lastResult ||
          typeof lastResult !== "object" ||
          Array.isArray(lastResult) ||
          lastResult.issue !== "reconnect"
        )
          continue;
        await tx.pluggyLink.updateMany({
          where: {
            id,
            userId: user.id,
            itemId,
            lastAttemptAt,
            lastResult: { path: ["issue"], equals: "reconnect" },
            syncRuns: { none: { status: "running", startedAt: lastAttemptAt ?? undefined } },
          },
          data: { lastError: null, lastAttemptAt: null, lastResult: { ...lastResult, issue: null } },
        });
      }
      return true;
    });
    if (!saved) return { ok: false, error: t("changed") };
    revalidatePath("/open-finance/connections");
    return { ok: true, data: await readConnections(user.id) };
  } catch (error) {
    return pluggyFailure(error, t("refresh"));
  }
}
