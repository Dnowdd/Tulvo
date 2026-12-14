import { parseCoverageDay, pluggyCoverageLimits } from "./statement-coverage";

export type PluggySyncRange = { firstDay: string; lastDay: string };

export function requestedPluggySyncRange(fromDay: unknown, toDay: unknown, now = new Date()): PluggySyncRange | null {
  if (
    typeof fromDay !== "string" ||
    typeof toDay !== "string" ||
    !parseCoverageDay(fromDay) ||
    !parseCoverageDay(toDay)
  ) {
    return null;
  }
  const limits = pluggyCoverageLimits(now);
  if (fromDay > toDay || fromDay < limits.from || toDay > limits.to) return null;
  return { firstDay: fromDay, lastDay: toDay };
}
