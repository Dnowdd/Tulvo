import "server-only";
import type { PluggyTransaction } from "@/lib/pluggy/statement";

const BASE = "https://api.pluggy.ai";
const MAX_PAGES = 20;

export class PluggyError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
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
}

async function call<T>(path: string, init: RequestInit & { apiKey?: string } = {}): Promise<T> {
  const { apiKey, headers, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(BASE + path, {
      ...rest,
      headers: { "content-type": "application/json", ...(apiKey ? { "X-API-KEY": apiKey } : {}), ...headers },
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch {
    throw new PluggyError("Não foi possível falar com o Pluggy agora. Tente de novo em instantes.", 0);
  }
  if (!response.ok) {
    const message =
      response.status === 401 || response.status === 403
        ? "O Pluggy recusou as credenciais. Confira o Client ID e o Client Secret."
        : response.status === 404
          ? "O Pluggy não encontrou essa conexão. Confira os IDs das conexões."
          : response.status === 429
            ? "O Pluggy limitou as requisições. Espere um pouco e tente de novo."
            : "O Pluggy respondeu com um erro. Tente de novo em instantes.";
    throw new PluggyError(message, response.status);
  }
  return (await response.json()) as T;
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
      throw new PluggyError("O Pluggy recusou as credenciais. Confira o Client ID e o Client Secret.", error.status);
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

export async function pluggyTransactions(apiKey: string, accountId: string, from: string, to: string) {
  const all: PluggyTransaction[] = [];
  let query: string | null = `?${new URLSearchParams({ accountId, dateFrom: from, dateTo: to })}`;
  for (let page = 0; query && page < MAX_PAGES; page++) {
    const data: { results: PluggyTransaction[]; next: string | null } = await call(`/v2/transactions${query}`, {
      apiKey,
    });
    all.push(...data.results);
    query = data.next && data.next.startsWith("?") ? data.next : null;
  }
  return all;
}
