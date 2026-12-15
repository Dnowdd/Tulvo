import type { PluggySyncSummary } from "./sync-review";
import { readBankBalanceSnapshot } from "./bank-balance";

export type PluggySyncIssue = "reconnect" | "outdated" | "updating" | "partial" | "unavailable";

export function pluggySyncIssue(
  item: { status?: string | null; executionStatus?: string | null; consentExpiresAt?: string | null } | null,
  now = new Date(),
): PluggySyncIssue | null {
  if (item?.consentExpiresAt && Date.parse(item.consentExpiresAt) <= now.getTime()) return "reconnect";
  switch (item?.executionStatus) {
    case "USER_AUTHORIZATION_EXPIRED":
    case "USER_AUTHORIZATION_REVOKED":
    case "USER_AUTHORIZATION_NOT_GRANTED":
    case "USER_AUTHORIZATION_PENDING":
      return "reconnect";
  }
  switch (item?.status) {
    case "LOGIN_ERROR":
    case "WAITING_USER_INPUT":
    case "WAITING_USER_ACTION":
      return "reconnect";
    case "OUTDATED":
      return "outdated";
    case "UPDATING":
      return "updating";
    case "UPDATED":
      return item.executionStatus === "PARTIAL_SUCCESS" ? "partial" : null;
    default:
      return "unavailable";
  }
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function dateStamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

export function readPluggySyncStatus(value: unknown): {
  summary: PluggySyncSummary | null;
  issue: PluggySyncIssue | null;
  observedProviderUpdatedAt: string | null;
  windowAnchorAt?: string | null;
  bankBalance?: NonNullable<ReturnType<typeof readBankBalanceSnapshot>>;
} {
  const { added, review, alreadyPresent, issue, observedProviderUpdatedAt, windowAnchorAt, bankBalance } =
    value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const balance = readBankBalanceSnapshot(bankBalance);
  return {
    summary:
      count(added) && count(review) ? { added, review, ...(count(alreadyPresent) ? { alreadyPresent } : {}) } : null,
    issue:
      issue === "reconnect" ||
      issue === "outdated" ||
      issue === "updating" ||
      issue === "partial" ||
      issue === "unavailable"
        ? issue
        : null,
    observedProviderUpdatedAt: dateStamp(observedProviderUpdatedAt) ? observedProviderUpdatedAt : null,
    ...(windowAnchorAt === null || dateStamp(windowAnchorAt) ? { windowAnchorAt } : {}),
    ...(balance ? { bankBalance: balance } : {}),
  };
}
