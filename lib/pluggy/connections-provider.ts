import "server-only";

import { PluggyError, pluggyGet } from "./client";

const PAGE_SIZE = 500;
const MAX_PAGES = 10;

function record(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

async function diagnosticPages(apiKey: string, path: string, params?: Record<string, string>) {
  let totalPages = 1;
  let expectedCount: number | null = null;
  const results: unknown[] = [];
  for (let page = 1; page <= totalPages; page++) {
    const query = new URLSearchParams({ ...params, page: String(page), pageSize: String(PAGE_SIZE) });
    const payload = record(await pluggyGet<unknown>(`${path}?${query}`, apiKey));
    const pages = payload?.totalPages;
    const count = payload?.total;
    if (
      payload?.page !== page ||
      typeof pages !== "number" ||
      !Number.isInteger(pages) ||
      pages < 0 ||
      pages > MAX_PAGES ||
      (page > 1 && pages !== totalPages) ||
      typeof count !== "number" ||
      !Number.isSafeInteger(count) ||
      count < 0 ||
      count > PAGE_SIZE * MAX_PAGES ||
      (expectedCount !== null && count !== expectedCount) ||
      !Array.isArray(payload.results) ||
      payload.results.length > PAGE_SIZE ||
      (pages === 0 && payload.results.length > 0)
    ) {
      throw new PluggyError("generic", 502);
    }
    totalPages = pages;
    expectedCount = count;
    results.push(...payload.results);
  }
  if (results.length !== expectedCount) throw new PluggyError("generic", 502);
  return results;
}

async function diagnosticAccounts(apiKey: string, itemId: string) {
  const rows = await diagnosticPages(apiKey, "/accounts", { itemId });
  return rows.map((value) => {
    const account = record(value);
    if (
      !account ||
      typeof account.itemId !== "string" ||
      account.itemId.toLowerCase() !== itemId.toLowerCase() ||
      typeof account.id !== "string" ||
      !account.id ||
      typeof account.type !== "string"
    ) {
      throw new PluggyError("generic", 502);
    }
    return {
      id: account.id,
      itemId,
      type: account.type,
      subtype: account.subtype,
    };
  });
}

async function diagnosticItem(apiKey: string, itemId: string) {
  const item = record(await pluggyGet<unknown>(`/items/${encodeURIComponent(itemId)}`, apiKey));
  if (
    !item ||
    typeof item.status !== "string" ||
    (typeof item.id === "string" && item.id.toLowerCase() !== itemId.toLowerCase())
  ) {
    throw new PluggyError("generic", 502);
  }
  return item;
}

export async function fetchPluggyConnectionReports(apiKey: string, id: string) {
  const [item, accounts, resources] = await Promise.allSettled([
    diagnosticItem(apiKey, id),
    diagnosticAccounts(apiKey, id),
    diagnosticPages(apiKey, `/items/${encodeURIComponent(id)}/resources`),
  ]);
  return { id, item, accounts, resources };
}
