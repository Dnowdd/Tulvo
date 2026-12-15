import "server-only";

import { PluggyError, pluggyItem, type PluggyAccount } from "@/lib/pluggy/client";
import { getPluggySources } from "@/lib/pluggy/connection";
import { pluggySyncIssue } from "./sync-status";

type LinkedSource = {
  itemId: string;
  providerAccountId: string;
  bankAccountId: string | null;
  creditCardId: string | null;
};

async function bankDataState(apiKey: string, itemId: string) {
  const item = await pluggyItem(apiKey, itemId).catch((error: unknown) => {
    if (error instanceof PluggyError && (error.status === 403 || error.status === 404)) return null;
    throw error;
  });
  const issue = pluggySyncIssue(item);
  const lastUpdatedAt = item?.lastUpdatedAt ? new Date(item.lastUpdatedAt) : null;
  return {
    providerUpdatedAt:
      lastUpdatedAt && !Number.isNaN(lastUpdatedAt.getTime()) && lastUpdatedAt.getTime() <= Date.now()
        ? lastUpdatedAt
        : undefined,
    issue,
    complete: issue === null,
  };
}

export function readSyncProvider(apiKey: string, itemId: string) {
  return Promise.allSettled([bankDataState(apiKey, itemId), getPluggySources({ apiKey, itemIds: [itemId] })]);
}

export function findPluggySyncSource(sources: PluggyAccount[], link: LinkedSource) {
  if (Boolean(link.bankAccountId) === Boolean(link.creditCardId)) return undefined;
  return sources.find(
    (candidate) =>
      candidate.id === link.providerAccountId &&
      candidate.itemId === link.itemId &&
      candidate.currencyCode === "BRL" &&
      (link.bankAccountId
        ? candidate.type === "BANK"
        : candidate.type === "CREDIT" && candidate.subtype === "CREDIT_CARD"),
  );
}
