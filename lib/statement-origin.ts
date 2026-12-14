export type StatementOrigin = "csv" | "pluggy" | "manual" | "unknown";
export type StatementLinkReason = "created" | "automatic" | "manual" | "transfer" | "split";

type OriginLink = {
  source: Exclude<StatementOrigin, "manual">;
  linkedAt: string | null;
  reason: StatementLinkReason | null;
};

export type StatementOriginDto = {
  id: string;
  kind: "bank" | "card";
  createdAt: string;
  origin: StatementOrigin;
  links: OriginLink[];
};

type StatementOriginRecord = {
  id: string;
  createdAt: Date;
  importOrigin: string | null;
};

type StatementOriginLinkRecord = {
  origin: string | null;
  linkedAt: Date | null;
  matchReason: string | null;
};

function originLink(record: StatementOriginLinkRecord): OriginLink {
  const { origin, linkedAt, matchReason } = record;
  return {
    source: origin === "csv" || origin === "pluggy" ? origin : "unknown",
    linkedAt: linkedAt?.toJSON() ?? null,
    reason:
      matchReason === "created" ||
      matchReason === "automatic" ||
      matchReason === "manual" ||
      matchReason === "transfer" ||
      matchReason === "split"
        ? matchReason
        : null,
  };
}

export function statementOriginDto(
  kind: StatementOriginDto["kind"],
  row: StatementOriginRecord,
  linkRecords: StatementOriginLinkRecord[],
): StatementOriginDto {
  const links = linkRecords.map(originLink);
  const original = row.importOrigin;
  const sources = new Set(links.flatMap(({ source, reason }) => (reason === "created" ? [source] : [])));
  let origin: StatementOrigin = "unknown";
  if (original === "csv" || original === "pluggy" || original === "manual") origin = original;
  else if (sources.size === 1) origin = [...sources][0];
  return { id: row.id, kind, createdAt: row.createdAt.toISOString(), origin, links };
}
