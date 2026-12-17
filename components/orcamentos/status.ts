import type { BudgetStatus } from "@/lib/budget-math";

export const statusTag: Record<BudgetStatus, string> = {
  ok: "bg-accent-soft text-accent-soft-text",
  warning: "bg-warn-soft text-warn",
  over: "bg-neg-soft text-neg",
};

export const statusBar: Record<BudgetStatus, string> = {
  ok: "var(--accent)",
  warning: "var(--warn)",
  over: "var(--neg)",
};

export const statusText: Record<BudgetStatus, string> = {
  ok: "text-muted",
  warning: "text-warn",
  over: "text-neg",
};
