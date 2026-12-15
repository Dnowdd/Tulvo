import { MAX_STATEMENT_ROWS } from "@/lib/statement-import-types";
import type { PluggySyncIssue } from "./sync-status";

export type PluggySyncTrigger = "manual" | "automatic" | "initial" | "consultation";
export type PluggySyncRunStatus = "running" | "success" | "partial" | "failed" | "blocked";

export type PluggySyncHistoryEntry = {
  kind: "bank" | "card";
  status: "created" | "matched" | "known" | "review";
  id: string | null;
  description: string;
  date: string;
  amountCents: number;
};

export type PluggySyncStoredEntry = PluggySyncHistoryEntry & { externalId?: string };

export type PluggySyncRunDto = {
  id: string;
  linkId: string | null;
  bankAccountId: string | null;
  creditCardId: string | null;
  sourceName: string;
  sourceLast4: string | null;
  trigger: PluggySyncTrigger;
  status: PluggySyncRunStatus;
  startedAt: string;
  finishedAt: string | null;
  fromDay: string;
  toDay: string;
  added: number;
  alreadyPresent: number;
  review: number;
  error: string | null;
  issue: PluggySyncIssue | null;
};

export type PluggySyncRunDetailDto = PluggySyncRunDto & {
  entries: (PluggySyncHistoryEntry & { localDate: string | null })[];
  entryCount: number;
  entriesTruncated: boolean;
};

const ABANDONED_AFTER_MS = 20 * 60 * 1000;

export function historyTrigger(value: string): PluggySyncTrigger {
  return value === "automatic" || value === "initial" || value === "consultation" ? value : "manual";
}

export function historyStatus(value: string, start: Date, now = new Date()): PluggySyncRunStatus {
  if (value === "running") return now.getTime() - start.getTime() > ABANDONED_AFTER_MS ? "failed" : value;
  return value === "success" || value === "partial" || value === "blocked" ? value : "failed";
}

export function successfulRunStatus(blocked: boolean, issue: PluggySyncIssue | null) {
  if (blocked) return "blocked";
  return issue ? "partial" : "success";
}

function record(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function cleanText(value: string, maxLength: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export function historySourceName(value: string) {
  return cleanText(value, 120);
}

function historyEntry(value: unknown): PluggySyncHistoryEntry | null {
  const entry = record(value);
  if (!entry) return null;
  const { kind, status, id, description, date, amountCents } = entry;
  if (
    (kind !== "bank" && kind !== "card") ||
    (status !== "created" && status !== "matched" && status !== "known" && status !== "review") ||
    typeof description !== "string" ||
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    new Date(date).toJSON()?.slice(0, 10) !== date ||
    typeof amountCents !== "number" ||
    !Number.isSafeInteger(amountCents)
  ) {
    return null;
  }
  return {
    kind,
    status,
    id: typeof id === "string" && id.length > 0 && id.length <= 255 ? id : null,
    description: cleanText(description, 160),
    date,
    amountCents,
  };
}

export function storedHistoryEntries(rows: PluggySyncStoredEntry[]) {
  const affected = rows.filter(({ status }) => status === "created" || status === "matched");
  const rest = rows.filter(({ status }) => status !== "created" && status !== "matched");
  const entries = [...affected, ...rest].slice(0, MAX_STATEMENT_ROWS).flatMap((row) => {
    const entry = historyEntry(row);
    if (!entry) return [];
    const { externalId } = row;
    return [
      {
        ...entry,
        ...((entry.status === "created" || entry.status === "matched") &&
        typeof externalId === "string" &&
        externalId.length > 0 &&
        externalId.length <= 255
          ? { externalId }
          : {}),
      },
    ];
  });
  return { count: rows.length, entries };
}

export function readHistoryEntries(value: unknown) {
  const stored = record(value);
  const rows = Array.isArray(stored?.entries) ? stored.entries : [];
  const entries = rows.slice(0, MAX_STATEMENT_ROWS).flatMap((row) => {
    const parsed = historyEntry(row);
    return parsed ? [parsed] : [];
  });
  const count = stored?.count;
  const entryCount =
    typeof count === "number" && Number.isSafeInteger(count) && count >= rows.length ? count : rows.length;
  return { entries, entryCount, entriesTruncated: entryCount > entries.length };
}
