import type { PluggyConnectionsDto } from "@/lib/actions/pluggy-connections";
import type { PluggyLinkDto } from "@/lib/actions/pluggy-links";
import { UUID_PATTERN } from "./config";
import { pluggyConsentStatus } from "./connection-summary";
import { pluggyToday } from "./statement";

const DAY_MS = 86_400_000;
const BILL_NOTICE_DAYS = 7;
const REVIEW_NOTICE_DAYS = 7;

type AlertItem = PluggyConnectionsDto["items"][number];
type AlertLink = Pick<
  PluggyLinkDto,
  | "id"
  | "itemId"
  | "name"
  | "bankAccountId"
  | "creditCardId"
  | "lastAttemptAt"
  | "lastError"
  | "lastSyncIssue"
  | "oldReview"
  | "balanceComparison"
  | "cardSnapshot"
>;

export type PluggyOldReview = { count: number; oldestDay: string };

export type PluggyAlertsData = {
  consents: {
    itemId: string;
    institution: string | null;
    state: "reconnect" | "expiring";
    expiresAt: string | null;
    daysRemaining: number | null;
    href: string;
  }[];
  balances: { linkId: string; name: string; amountCents: number; href: string }[];
  bills: { id: string; linkId: string; name: string; dueDay: string; totalCents: number; href: string }[];
  reviews: (PluggyOldReview & { linkId: string; name: string; kind: "bank" | "card"; href: string })[];
};

function calendarDay(value: string) {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value) : NaN;
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
}

export function oldPluggyReview(
  rows: readonly { externalId: string; date: string }[],
  today: string,
): PluggyOldReview | null {
  const cutoff = calendarDay(today) - REVIEW_NOTICE_DAYS * DAY_MS;
  const dates = new Map<string, string | null>();
  for (const row of rows) {
    if (!Number.isFinite(calendarDay(row.date))) continue;
    const existing = dates.get(row.externalId);
    if (existing === undefined) dates.set(row.externalId, row.date);
    else if (existing !== row.date) dates.set(row.externalId, null);
  }
  let count = 0;
  let oldestDay: string | null = null;
  for (const day of dates.values()) {
    if (!day || !(calendarDay(day) <= cutoff)) continue;
    count++;
    if (!oldestDay || day < oldestDay) oldestDay = day;
  }
  return oldestDay ? { count, oldestDay } : null;
}

function needsReconnect(item: AlertItem | undefined, checkedAt: string | null, links: readonly AlertLink[]) {
  if (item?.status === "reconnect") return true;
  if (!links.some(({ lastSyncIssue }) => lastSyncIssue === "reconnect")) return false;
  if (!item || item.status === "unchecked" || item.status === "error" || item.status === "unavailable") return true;
  const checked = Date.parse(checkedAt ?? "");
  return (
    !Number.isFinite(checked) ||
    links.some(
      ({ lastSyncIssue, lastAttemptAt }) => lastSyncIssue === "reconnect" && Date.parse(lastAttemptAt ?? "") > checked,
    )
  );
}

function billAlert(link: AlertLink, name: string, today: number, now: number): PluggyAlertsData["bills"] {
  const bills = link.cardSnapshot?.bills;
  if (!link.creditCardId || bills?.status !== "available") return [];
  const updated = Date.parse(bills.updatedAt ?? "");
  if (!Number.isFinite(updated) || updated > now || now - updated > DAY_MS) return [];
  const href = `/cartoes#cartao-${encodeURIComponent(link.creditCardId)}`;
  return (bills.data ?? []).flatMap((bill, index) => {
    const due = calendarDay(bill.dueDate);
    const totalCents = Math.round(bill.total * 100);
    if (
      !(due >= today && due <= today + BILL_NOTICE_DAYS * DAY_MS) ||
      !Number.isSafeInteger(totalCents) ||
      totalCents <= 0
    ) {
      return [];
    }
    return [
      { id: `${link.id}-${bill.dueDate}-${index}`, linkId: link.id, name, dueDay: bill.dueDate, totalCents, href },
    ];
  });
}

export function buildPluggyAlerts(
  diagnostics: PluggyConnectionsDto | null,
  links: readonly AlertLink[],
  now = new Date(),
): PluggyAlertsData {
  const result: PluggyAlertsData = { consents: [], balances: [], bills: [], reviews: [] };
  if (diagnostics && (!diagnostics.enabled || !diagnostics.configured)) return result;
  const day = pluggyToday(now);
  const today = calendarDay(day);
  const items = new Map<string, { item?: AlertItem; links: AlertLink[] }>();
  for (const item of diagnostics?.items ?? []) {
    if (UUID_PATTERN.test(item.id)) items.set(item.id.toLowerCase(), { item, links: [] });
  }
  for (const link of links) {
    if (!UUID_PATTERN.test(link.itemId) || Boolean(link.bankAccountId) === Boolean(link.creditCardId)) continue;
    const itemId = link.itemId.toLowerCase();
    const group = items.get(itemId);
    if (group) group.links.push(link);
    else if (!diagnostics) items.set(itemId, { links: [link] });
  }

  for (const [itemId, { item, links: members }] of items) {
    const consent = pluggyConsentStatus(item?.consentExpiresAt ?? null, now);
    const reconnect =
      consent.consentState === "expired" || needsReconnect(item, diagnostics?.checkedAt ?? null, members);
    if (reconnect || consent.consentState === "expiring") {
      result.consents.push({
        itemId,
        institution: item?.institution ?? null,
        state: reconnect ? "reconnect" : "expiring",
        expiresAt: item?.consentExpiresAt ?? null,
        daysRemaining: consent.consentDaysRemaining,
        href: `#pluggy-connection-${itemId}`,
      });
    }

    const destinations = new Map(item?.links.map(({ id, name }) => [id, name]));
    for (const link of members) {
      const name = destinations.get(link.id) ?? link.name;
      const comparison = link.balanceComparison;
      if (
        link.bankAccountId &&
        !reconnect &&
        !link.lastError &&
        !link.lastSyncIssue &&
        comparison?.status === "comparable" &&
        comparison.basis === "available" &&
        comparison.bank?.day === day &&
        comparison.local.day === day &&
        Number.isSafeInteger(comparison.differenceCents) &&
        comparison.differenceCents
      ) {
        result.balances.push({
          linkId: link.id,
          name,
          amountCents: comparison.differenceCents,
          href: `/contas#conta-${encodeURIComponent(link.bankAccountId)}`,
        });
      }
      if (!reconnect) result.bills.push(...billAlert(link, name, today, now.getTime()));
      if (link.oldReview) {
        const kind = link.bankAccountId ? "bank" : "card";
        const anchor = `#pluggy-review-${encodeURIComponent(link.id)}`;
        result.reviews.push({
          ...link.oldReview,
          linkId: link.id,
          name,
          kind,
          href: `/open-finance/review${kind === "card" ? "?from=cards" : ""}${anchor}`,
        });
      }
    }
  }

  result.consents.sort(
    (a, b) =>
      Number(b.state === "reconnect") - Number(a.state === "reconnect") ||
      (a.daysRemaining ?? Infinity) - (b.daysRemaining ?? Infinity) ||
      a.itemId.localeCompare(b.itemId),
  );
  result.balances.sort((a, b) => Math.abs(b.amountCents) - Math.abs(a.amountCents));
  result.bills.sort((a, b) => a.dueDay.localeCompare(b.dueDay));
  result.reviews.sort((a, b) => a.oldestDay.localeCompare(b.oldestDay));
  return result;
}
