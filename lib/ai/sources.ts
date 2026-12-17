export const DATA_SOURCE_KINDS = [
  "transactions",
  "cardExpenses",
  "spending",
  "budgets",
  "bills",
  "subscriptions",
  "overview",
  "cashflow",
  "projection",
] as const;

export type DataSourceKind = (typeof DATA_SOURCE_KINDS)[number];

export interface DataSource {
  kind: DataSourceKind;
  count: number;
  from?: string;
  to?: string;
  href?: string;
}

export const MAX_SOURCES = 6;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function singleMonth(from: string, to: string) {
  if (!DAY.test(from) || !DAY.test(to) || from.slice(0, 7) !== to.slice(0, 7) || !from.endsWith("-01")) return null;
  const [y, m] = from.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return to === `${from.slice(0, 7)}-${String(last).padStart(2, "0")}` ? from.slice(0, 7) : null;
}

export interface StatementLink {
  from: string;
  to: string;
  q?: string;
  categoryId?: string;
  tagId?: string;
  accountId?: string;
  type?: "entradas" | "saidas";
  cards?: boolean;
}

export function statementHref(link: StatementLink) {
  const month = singleMonth(link.from, link.to);
  if (!month) return undefined;
  const params = new URLSearchParams({ mes: month });
  if (link.q) params.set("q", link.q);
  if (link.categoryId) params.set("categoria", link.categoryId);
  if (link.tagId) params.set("tag", link.tagId);
  if (link.accountId) params.set("conta", link.accountId);
  if (link.type) params.set("tipo", link.type);
  if (link.cards) params.set("cartao", "1");
  return `/extrato?${params.toString()}`;
}

export function mergeSources(sources: readonly DataSource[]): DataSource[] {
  const merged = new Map<string, DataSource>();
  for (const source of sources) {
    const key = [source.kind, source.from ?? "", source.to ?? "", source.href ?? ""].join("|");
    const seen = merged.get(key);
    if (!seen || source.count > seen.count) merged.set(key, source);
  }
  return [...merged.values()].slice(0, MAX_SOURCES);
}
