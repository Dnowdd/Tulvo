import { createHash } from "node:crypto";
import { readHistoryEntries } from "./sync-history";

export type PluggyUndoRowReason =
  "changed" | "missing" | "paid" | "dependent" | "identity_changed" | "already_undone" | "unverified";

export type PluggyUndoReason = "unavailable" | "truncated" | "nothing_to_undo" | "already_undone";

export type PluggyUndoEntry = {
  key: string;
  kind: "bank" | "card";
  status: "created" | "matched";
  id: string;
  externalId: string;
  description: string;
  date: string;
  amountCents: number;
};

export type PluggyUndoRow = Omit<PluggyUndoEntry, "externalId"> & {
  eligible: boolean;
  reason: PluggyUndoRowReason | null;
  effectCents: number;
};

export type PluggyUndoPreview = {
  runId: string;
  version: string;
  rows: PluggyUndoRow[];
  reason: PluggyUndoReason | null;
};

export type PluggyUndoInspection = { reason: PluggyUndoRowReason | null; state: string };

const MAX_CENTS = 99_999_999_999_999;
export const undoTokenPattern = /^[A-Za-z0-9_-]{43}$/;

function record(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function undoHash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("base64url");
}

export function readUndoEntries(
  value: unknown,
  kind: "bank" | "card",
  expectedCreated: number,
): { entries: PluggyUndoEntry[]; reason: PluggyUndoReason | null } {
  const stored = record(value);
  if (
    !Array.isArray(stored?.entries) ||
    typeof stored.count !== "number" ||
    !Number.isSafeInteger(stored.count) ||
    stored.count < stored.entries.length
  ) {
    return { entries: [], reason: "unavailable" };
  }

  if (stored.count > stored.entries.length) return { entries: [], reason: "truncated" };
  const history = readHistoryEntries(stored);
  if (history.entriesTruncated) return { entries: [], reason: "unavailable" };

  const entries: PluggyUndoEntry[] = [];
  const localIds = new Set<string>();
  const externalIds = new Set<string>();
  for (const [index, row] of history.entries.entries()) {
    if (row.status !== "created" && row.status !== "matched") continue;
    const externalId = record(stored.entries[index])?.externalId;
    if (
      row.kind !== kind ||
      !row.id ||
      typeof externalId !== "string" ||
      !externalId.trim() ||
      externalId.length > 255 ||
      row.amountCents === 0 ||
      Math.abs(row.amountCents) > MAX_CENTS ||
      (kind === "card" && row.amountCents < 0) ||
      localIds.has(row.id) ||
      externalIds.has(externalId)
    ) {
      return { entries: [], reason: "unavailable" };
    }
    localIds.add(row.id);
    externalIds.add(externalId);
    const key = undoHash([row.kind, row.status, row.id, externalId]);
    entries.push({ ...row, id: row.id, status: row.status, externalId, key });
  }

  const created = entries.filter(({ status }) => status === "created").length;
  if (created !== expectedCreated) {
    return { entries: [], reason: "unavailable" };
  }
  return { entries, reason: entries.length ? null : "nothing_to_undo" };
}

export function readUndoKeys(value: unknown, undoneAt: Date | null, entries: PluggyUndoEntry[]) {
  if (value === null) return undoneAt === null ? new Set<string>() : null;
  if (!undoneAt) return null;
  const keys = record(value)?.keys;
  if (!Array.isArray(keys) || keys.length === 0) return null;
  const allowed = new Set(entries.map(({ key }) => key));
  const undone = new Set<string>();
  for (const key of keys) {
    if (typeof key !== "string" || !allowed.has(key) || undone.has(key)) return null;
    undone.add(key);
  }
  return undone;
}

export function undoPreview(
  runId: string,
  entries: PluggyUndoEntry[],
  undone: ReadonlySet<string>,
  inspections: ReadonlyMap<string, PluggyUndoInspection>,
  reason: PluggyUndoReason | null,
): PluggyUndoPreview {
  const rows = entries.map(({ key, kind, status, id, description, date, amountCents }) => {
    const inspection = inspections.get(key);
    const rowReason = undone.has(key) ? "already_undone" : inspection ? inspection.reason : "unverified";
    const eligible = !reason && rowReason === null;
    return {
      key,
      kind,
      status,
      id,
      description,
      date,
      amountCents,
      eligible,
      reason: rowReason,
      effectCents: eligible && status === "created" ? -amountCents : 0,
    };
  });
  const version = undoHash([
    runId,
    reason,
    entries,
    [...undone].sort(),
    rows.map((row) => [row.key, row.reason, inspections.get(row.key)?.state]),
  ]);
  return { runId, rows, version, reason };
}
