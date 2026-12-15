import "server-only";
import type { PluggyTransaction } from "@/lib/pluggy/statement";

const BASE = "https://api.pluggy.ai";
const MAX_PAGES = 20;

export type PluggyErrorCode = "network" | "credentials" | "notFound" | "rateLimit" | "generic";

export class PluggyError extends Error {
  constructor(
    readonly code: PluggyErrorCode,
    readonly status: number,
  ) {
    super(code);
  }
}

export interface PluggyAccount {
  id: string;
  itemId: string;
  type: "BANK" | "CREDIT";
  subtype: string;
  name: string;
  marketingName?: string | null;
  number: string;
  balance: number;
  currencyCode: string;
  updatedAt?: string;
  creditData?: unknown;
  bankData?: unknown;
}

async function call<T>(path: string, init: RequestInit & { apiKey?: string } = {}): Promise<T> {
  const { apiKey, headers, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(BASE + path, {
      ...rest,
      headers: { "content-type": "application/json", ...(apiKey ? { "X-API-KEY": apiKey } : {}), ...headers },
      signal: rest.signal ?? AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch {
    throw new PluggyError("network", 0);
  }
  if (!response.ok) {
    const code: PluggyErrorCode =
      response.status === 401 || response.status === 403
        ? "credentials"
        : response.status === 404
          ? "notFound"
          : response.status === 429
            ? "rateLimit"
            : "generic";
    throw new PluggyError(code, response.status);
  }
  return (await response.json()) as T;
}

export function pluggyGet<T>(path: string, apiKey: string, signal?: AbortSignal) {
  return call<T>(path, { apiKey, signal });
}

export async function pluggyApiKey(clientId: string, clientSecret: string) {
  try {
    const { apiKey } = await call<{ apiKey: string }>("/auth", {
      method: "POST",
      body: JSON.stringify({ clientId, clientSecret }),
    });
    return apiKey;
  } catch (error) {
    if (error instanceof PluggyError && error.status >= 400 && error.status < 500 && error.status !== 429) {
      throw new PluggyError("credentials", error.status);
    }
    throw error;
  }
}

export async function pluggyAccounts(apiKey: string, itemId: string) {
  const { results } = await call<{ results: PluggyAccount[] }>(`/accounts?itemId=${encodeURIComponent(itemId)}`, {
    apiKey,
  });
  return results;
}

export function pluggyItem(apiKey: string, itemId: string) {
  return call<{
    lastUpdatedAt?: string | null;
    status?: string | null;
    executionStatus?: string | null;
    consentExpiresAt?: string | null;
  }>(`/items/${encodeURIComponent(itemId)}`, { apiKey });
}

export async function pluggyTransactions(apiKey: string, accountId: string, from: string, to: string) {
  const all: PluggyTransaction[] = [];
  let query: string | null = `?${new URLSearchParams({ accountId, dateFrom: from, dateTo: to })}`;
  for (let page = 0; query && page < MAX_PAGES; page++) {
    const data: { results: PluggyTransaction[]; next: string | null } = await call(`/v2/transactions${query}`, {
      apiKey,
    });
    all.push(...data.results);
    if (data.next && !data.next.startsWith("?")) throw new PluggyError("generic", 502);
    query = data.next;
  }
  if (query) throw new PluggyError("generic", 502);
  return all;
}
