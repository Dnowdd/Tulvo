import { pendingOccurrences, type RecurrenceRule } from "@/lib/recurrence-math";

export type RecurringProjectionEntry = {
  id: string;
  description: string;
  amountCents: number;
  kind: "ENTRADA" | "SAIDA" | "MOVIMENTACAO";
  accountId: string;
  toAccountId: string | null;
  rule: RecurrenceRule;
  resolved: ReadonlySet<string>;
};

export type CashIncome = {
  id: string;
  label: string;
  day: string;
  amountCents: number;
  confidence: "estimated";
  kind: "income";
};

export type RecurringOutflow = {
  id: string;
  label: string;
  day: string;
  amountCents: number;
  confidence: "estimated";
  kind: "bill";
};

export function recurringDirection(
  entry: Pick<RecurringProjectionEntry, "kind" | "accountId" | "toAccountId">,
  activeAccountIds: ReadonlySet<string>,
) {
  const from = activeAccountIds.has(entry.accountId);
  if (entry.kind === "SAIDA") return from ? "out" : null;
  if (entry.kind === "ENTRADA") return from ? "in" : null;
  const to = Boolean(entry.toAccountId && activeAccountIds.has(entry.toAccountId));
  if (from && to) return null;
  if (from) return "out";
  return to ? "in" : null;
}

export function projectRecurringCashFlow(
  entries: readonly RecurringProjectionEntry[],
  activeAccountIds: ReadonlySet<string>,
  window: { from: string; to: string; incomeFrom: string; incomeTo: string },
  limit = 60,
) {
  const outflows: RecurringOutflow[] = [];
  const incomes: CashIncome[] = [];
  for (const entry of entries) {
    const direction = recurringDirection(entry, activeAccountIds);
    if (!direction || entry.amountCents <= 0) continue;
    for (const day of pendingOccurrences(entry.rule, entry.resolved, window.from, window.to, limit)) {
      if (direction === "out") {
        outflows.push({
          id: `bill:${entry.id}:${day}`,
          label: entry.description,
          day,
          amountCents: entry.amountCents,
          confidence: "estimated",
          kind: "bill",
        });
      } else if (day >= window.incomeFrom && day <= window.incomeTo) {
        incomes.push({
          id: `income:${entry.id}:${day}`,
          label: entry.description,
          day,
          amountCents: entry.amountCents,
          confidence: "estimated",
          kind: "income",
        });
      }
    }
  }
  return { outflows, incomes };
}
