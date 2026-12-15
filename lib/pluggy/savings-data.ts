import "server-only";

import { isDemoEmail } from "@/lib/demo-config";
import { pluggyGet } from "@/lib/pluggy/client";
import { pluggyEnabled } from "@/lib/pluggy/config";
import {
  createSavingsLinksView,
  createSavingsView,
  isSavingsRecord,
  readReservedEntries,
  readSavingsInvestment,
  readSavingsItems,
  type PluggySavingsEntry,
  type PluggySavingsPageData,
} from "@/lib/pluggy/savings";
import { prisma } from "@/lib/prisma";

const MAX_PAGES = 20;
const MAX_ACCOUNTS = 100;
const ACCOUNT_CONCURRENCY = 4;

export async function getPluggySavings(user: { id: string; email: string }): Promise<PluggySavingsPageData | null> {
  if (!pluggyEnabled() || isDemoEmail(user.email)) return null;
  const settings = await prisma.pluggySettings.findUnique({
    where: { userId: user.id },
    select: {
      clientId: true,
      itemIds: true,
      savingsSnapshot: true,
      savingsCheckedAt: true,
      savingsLinks: {
        where: { cofrinho: { userId: user.id, archivedAt: null } },
        select: {
          itemId: true,
          investmentId: true,
          investmentName: true,
          cofrinhoId: true,
          cofrinho: { select: { name: true } },
        },
        orderBy: { investmentId: "asc" },
      },
    },
  });
  if (!settings) return { data: { configured: false }, links: [], linkableInvestments: [] };
  const items = readSavingsItems(settings.savingsSnapshot, settings.clientId, settings.itemIds);
  return {
    data: createSavingsView(settings),
    ...createSavingsLinksView(items, settings.itemIds, settings.savingsLinks),
  };
}

function isItemBankAccount(value: unknown, itemId: string): value is Record<string, unknown> & { id: string } {
  return (
    isSavingsRecord(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    value.type === "BANK" &&
    value.currencyCode === "BRL" &&
    typeof value.itemId === "string" &&
    value.itemId.toLowerCase() === itemId.toLowerCase()
  );
}

export async function fetchPluggyReserves(apiKey: string, itemId: string) {
  const query = new URLSearchParams({ itemId });
  const data = await pluggyGet<unknown>(`/accounts?${query}`, apiKey);
  if (!isSavingsRecord(data) || !Array.isArray(data.results)) throw new Error("invalid accounts");

  const accounts = new Map(
    data.results.filter((value) => isItemBankAccount(value, itemId)).map((value) => [value.id, value]),
  );
  if (accounts.size > MAX_ACCOUNTS) throw new Error("account limit");

  const entries: PluggySavingsEntry[] = [];
  const batch = [...accounts.values()];
  for (let start = 0; start < batch.length; start += ACCOUNT_CONCURRENCY) {
    const matching = await Promise.all(
      batch.slice(start, start + ACCOUNT_CONCURRENCY).map(async (source) => {
        if (isSavingsRecord(source.bankData)) {
          if (Array.isArray(source.bankData.reservedBalances)) return readReservedEntries(source, itemId);
          if (source.bankData.hasReservedBalance === false) return [];
        }
        const detail = await pluggyGet<unknown>(`/accounts/${encodeURIComponent(source.id)}`, apiKey);
        if (!isItemBankAccount(detail, itemId) || detail.id !== source.id) throw new Error("invalid account");
        return readReservedEntries(detail, itemId);
      }),
    );
    entries.push(...matching.flat());
  }
  return entries;
}

export async function* fetchPluggyInvestmentRecordPages(apiKey: string, itemId: string, signal?: AbortSignal) {
  const visited = new Set<string>();
  let query: string | null = `?${new URLSearchParams({ itemId })}`;
  for (let page = 0; query && page < MAX_PAGES; page++) {
    const data: unknown = await pluggyGet<unknown>(`/v2/investments${query}`, apiKey, signal);
    if (!isSavingsRecord(data) || !Array.isArray(data.results)) throw new Error("invalid investments");

    yield data.results as unknown[];
    if (data.next === null) {
      query = null;
    } else {
      if (typeof data.next !== "string" || !data.next.startsWith("?")) throw new Error("invalid investments page");
      const params = new URLSearchParams(data.next);
      const after = params.get("after");
      if (
        params.get("itemId")?.toLowerCase() !== itemId.toLowerCase() ||
        params.getAll("itemId").length !== 1 ||
        params.getAll("after").length !== 1 ||
        !after ||
        visited.has(after)
      ) {
        throw new Error("invalid investments cursor");
      }
      visited.add(after);
      query = data.next;
    }
  }
  if (query) throw new Error("investments page limit");
}

export async function fetchPluggySavingsInvestments(apiKey: string, itemId: string) {
  const entries = new Map<string, PluggySavingsEntry>();
  for await (const rows of fetchPluggyInvestmentRecordPages(apiKey, itemId)) {
    for (const row of rows) {
      const entry = readSavingsInvestment(row, itemId);
      if (entry && !entries.has(entry.id)) entries.set(entry.id, entry);
    }
  }
  return [...entries.values()];
}
