export type HistoryParams = Record<string, string | string[] | undefined>;

function historyId(value: string | string[] | undefined) {
  return typeof value === "string" && /^[\w-]{1,100}$/.test(value) ? value : undefined;
}

export function historyQuery(params: HistoryParams) {
  return {
    from: params.from === "cards" ? "cards" : undefined,
    linkId: historyId(params.linkId),
    cursor: historyId(params.cursor),
  };
}

export function historyHref(query: ReturnType<typeof historyQuery>, runId?: string) {
  return {
    pathname: runId ? `/open-finance/history/${encodeURIComponent(runId)}` : "/open-finance/history",
    query,
  };
}
