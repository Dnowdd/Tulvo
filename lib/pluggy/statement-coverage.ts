import { isoDay } from "@/lib/dates";
import { PLUGGY_MAX_DAYS } from "./config";
import { pluggyToday } from "./statement";

const DAY = 86_400_000;
const DEFAULT_DAYS = 30;

export type PluggyCoverageRange = { from: string; to: string };

export type PluggyCoverageLink = {
  id: string;
  bankAccountId: string;
  name: string;
  canStageReview: boolean;
  coveredDays: number;
  totalDays: number;
  windows: PluggyCoverageRange[];
  gaps: PluggyCoverageRange[];
};

export type PluggyStatementCoverage = {
  enabled: boolean;
  adjusted: boolean;
  range: PluggyCoverageRange;
  limits: PluggyCoverageRange;
  links: PluggyCoverageLink[];
};

type CoverageRun = {
  trigger?: string;
  status: string;
  startedAt: Date;
  finishedAt: Date | null;
  fromDay: Date;
  toDay: Date;
  error: string | null;
  issue: string | null;
};

function asRange(from: number, to: number): PluggyCoverageRange {
  return { from: isoDay(new Date(from)), to: isoDay(new Date(to)) };
}

export function parseCoverageDay(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && isoDay(date) === value ? date : null;
}

export function pluggyCoverageLimits(now = new Date()): PluggyCoverageRange {
  const today = Date.parse(pluggyToday(now));
  return asRange(today - PLUGGY_MAX_DAYS * DAY, today);
}

export function normalizePluggyCoverageRange(requested?: Partial<PluggyCoverageRange>, now = new Date()) {
  const limits = pluggyCoverageLimits(now);
  const min = Date.parse(limits.from);
  const max = Date.parse(limits.to);
  const start = parseCoverageDay(requested?.from);
  const end = parseCoverageDay(requested?.to);
  if (!start || !end || start > end) {
    return { range: asRange(max - (DEFAULT_DAYS - 1) * DAY, max), limits, adjusted: requested !== undefined };
  }
  const clamp = (value: number) => Math.max(min, Math.min(max, value));
  const range = asRange(clamp(start.getTime()), clamp(end.getTime()));
  return { range, limits, adjusted: range.from !== requested?.from || range.to !== requested?.to };
}

export function summarizePluggyCoverage(range: PluggyCoverageRange, runs: CoverageRun[]) {
  const start = Date.parse(range.from);
  const end = Date.parse(range.to);
  const intervals = runs
    .flatMap((run) => {
      if (
        run.trigger === "consultation" ||
        run.status !== "success" ||
        run.issue !== null ||
        run.error !== null ||
        !run.finishedAt ||
        !(run.finishedAt >= run.startedAt)
      ) {
        return [];
      }
      const from = Math.max(run.fromDay.getTime(), start);
      const to = Math.min(run.toDay.getTime(), end);
      return from <= to ? [{ from, to }] : [];
    })
    .sort((a, b) => a.from - b.from || b.to - a.to);

  const merged: typeof intervals = [];
  for (const interval of intervals) {
    const last = merged.at(-1);
    if (last && interval.from <= last.to + DAY) last.to = Math.max(last.to, interval.to);
    else merged.push(interval);
  }

  const windows: PluggyCoverageRange[] = [];
  const gaps: PluggyCoverageRange[] = [];
  let coveredDays = 0;
  let uncoveredFrom = start;
  for (const { from, to } of merged) {
    if (uncoveredFrom < from) gaps.push(asRange(uncoveredFrom, from - DAY));
    windows.push(asRange(from, to));
    coveredDays += (to - from) / DAY + 1;
    uncoveredFrom = to + DAY;
  }
  if (uncoveredFrom <= end) gaps.push(asRange(uncoveredFrom, end));

  return { windows, gaps, coveredDays, totalDays: (end - start) / DAY + 1 };
}
