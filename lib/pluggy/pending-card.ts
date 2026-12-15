import {
  invoiceRecord,
  readPluggyCardAuthorization,
  readPluggyInvoiceEvidence,
  type PluggyCardAuthorization,
  type PluggyInvoiceEvidence,
  type PluggyInvoiceScope,
} from "./invoice-evidence";
import { pluggyToday } from "./statement";
import { normalizeCardDescription } from "./sync-review";

const DAY_MS = 86_400_000;
const RETENTION_DAYS = 45;
const POSSIBLE_DAYS = 7;
const MAX_HISTORY = 450;
type State = "pending" | "unverified" | "confirmed" | "possible";
type Posted = PluggyCardAuthorization & { billId: string | null };
type Observation = {
  authorization: PluggyCardAuthorization;
  lastSeenDay: string;
  status: State;
  posted: Posted | null;
};
type PendingCardRow = {
  id: string;
  description: string;
  day: string;
  amountCents: number;
  lastSeenDay: string;
  status: State;
  cardLast4?: string;
  posted: { description: string; day: string; amountCents: number; billId: string | null } | null;
};
export type PendingCardView = { status: "unavailable" | "partial" | "complete"; rows: PendingCardRow[] };

function dayValue(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return new Date(value).toJSON()?.slice(0, 10) === value ? value : null;
}

function safeText(value: unknown, max: number) {
  return typeof value === "string" && value.trim() && value.length <= max && !/[\p{Cc}\p{Cf}]/u.test(value)
    ? value
    : null;
}

function readHistory(snapshot: unknown): Observation[] {
  const history = invoiceRecord(snapshot)?.authorizationHistory;
  if (!Array.isArray(history)) return [];
  return history.slice(0, MAX_HISTORY).flatMap<Observation>((value) => {
    const row = invoiceRecord(value);
    const authorization = readPluggyCardAuthorization(row?.authorization);
    const lastSeenDay = dayValue(row?.lastSeenDay);
    if (!authorization || !lastSeenDay) return [];
    if (row?.status === "confirmed" || row?.status === "possible") {
      const posted = readPluggyCardAuthorization(row.posted);
      if (posted)
        return [
          {
            authorization,
            lastSeenDay,
            status: row.status,
            posted: {
              ...posted,
              billId: safeText(invoiceRecord(row.posted)?.billId, 100),
            },
          } satisfies Observation,
        ];
    }
    return [
      {
        authorization,
        lastSeenDay,
        posted: null,
        status: row?.status === "pending" ? "pending" : "unverified",
      } satisfies Observation,
    ];
  });
}

function retained(history: Observation[], today: string) {
  const cutoff = new Date(Date.parse(today) - RETENTION_DAYS * DAY_MS).toISOString().slice(0, 10);
  return history.filter(
    ({ authorization, lastSeenDay }) =>
      lastSeenDay >= cutoff && lastSeenDay <= today && authorization.date <= lastSeenDay,
  );
}

function uniqueMatch<T>(left: T[], candidates: (value: T) => PluggyCardAuthorization[]) {
  const ledger = new Map<PluggyCardAuthorization, number>();
  const values = left.map(candidates);
  for (const row of values) {
    for (const candidate of row) ledger.set(candidate, (ledger.get(candidate) ?? 0) + 1);
  }
  return values.map((row) => (row.length === 1 && ledger.get(row[0]) === 1 ? row[0] : null));
}

function stableCandidates(row: PluggyCardAuthorization, values: PluggyCardAuthorization[]) {
  const date = Date.parse(row.date);
  const nearby = values.filter((value) => Math.abs(Date.parse(value.date) - date) <= RETENTION_DAYS * DAY_MS);
  const direct = nearby.filter(({ sourcePluggyId }) => sourcePluggyId === row.sourcePluggyId);
  return direct.length ? direct : nearby.filter(({ externalId }) => externalId === row.externalId);
}

function plausible(a: PluggyCardAuthorization, b: PluggyCardAuthorization) {
  if (
    a.amountCents !== b.amountCents ||
    (a.cardLast4 && b.cardLast4 && a.cardLast4 !== b.cardLast4) ||
    Math.abs(Date.parse(a.date) - Date.parse(b.date)) > POSSIBLE_DAYS * DAY_MS
  )
    return false;
  const normalized = normalizeCardDescription(a.description);
  return normalized.length >= 4 && normalized === normalizeCardDescription(b.description);
}

function updateObservations(previous: Observation[], rows: PluggyCardAuthorization[], today: string) {
  const matches = uniqueMatch(previous, ({ authorization }) => stableCandidates(authorization, rows));
  const present = new Set(matches);
  const observations = previous.map((row, index): Observation => {
    const current = matches[index];
    if (row.status === "confirmed") return row;
    return current
      ? { authorization: current, lastSeenDay: today, status: "pending", posted: null }
      : { ...row, status: "unverified" };
  });
  for (const authorization of rows) {
    if (!present.has(authorization))
      observations.push({ authorization, lastSeenDay: today, status: "pending", posted: null });
  }
  return observations;
}

function associatedBill(posted: PluggyCardAuthorization, evidence: PluggyInvoiceEvidence) {
  const direct = evidence.rows.filter(({ sourcePluggyId }) => sourcePluggyId === posted.sourcePluggyId);
  if (direct.length) return direct.length === 1 ? direct[0].billId : null;
  const alias = evidence.rows.filter(({ externalId }) => externalId === posted.externalId);
  return alias.length === 1 ? alias[0].billId : null;
}

function resolveObservations(rows: Observation[], evidence: PluggyInvoiceEvidence): Observation[] {
  const pending = evidence.pending;
  if (!pending) return rows;
  const existingConfirmed = rows.flatMap((row) => (row.status === "confirmed" && row.posted ? [row.posted] : []));
  const unclaimed = pending.posted.filter((posted) => !stableCandidates(posted, existingConfirmed).length);
  const exactCandidates = rows.map((row) =>
    row.status === "confirmed" ? [] : stableCandidates(row.authorization, unclaimed),
  );
  const exact = uniqueMatch(
    rows.map((_, index) => index),
    (index) => exactCandidates[index],
  );
  const considered = new Set(exactCandidates.flat());
  const fallback = pending.complete
    ? uniqueMatch(
        rows.map((_, index) => index),
        (index) => {
          const row = rows[index];
          return row.status === "confirmed" || exactCandidates[index].length
            ? []
            : unclaimed.filter((candidate) => !considered.has(candidate) && plausible(row.authorization, candidate));
        },
      )
    : [];

  return rows.map((row, index): Observation => {
    if (row.status === "confirmed") {
      if (!row.posted || row.posted.billId) return row;
      const billId = associatedBill(row.posted, evidence);
      return billId ? { ...row, posted: { ...row.posted, billId } } : row;
    }
    const confirmed = exact[index];
    if (confirmed)
      return { ...row, status: "confirmed", posted: { ...confirmed, billId: associatedBill(confirmed, evidence) } };
    if (row.status === "pending") return row;
    if (!pending.complete && row.posted) return { ...row, status: "possible" };
    const possible = fallback[index];
    return possible
      ? { ...row, status: "possible", posted: { ...possible, billId: associatedBill(possible, evidence) } }
      : { ...row, posted: null };
  });
}

export function mergePendingCardHistory(
  evidence: PluggyInvoiceEvidence,
  previousSnapshot: unknown,
  scope: PluggyInvoiceScope,
) {
  const previousEvidence = readPluggyInvoiceEvidence(previousSnapshot, scope);
  const previous = previousEvidence?.pending ? readHistory(previousSnapshot) : [];
  if (!evidence.pending) return previous;
  const today = pluggyToday(new Date(evidence.collectedAt));
  const observations = updateObservations(retained(previous, today), evidence.pending.rows, today);
  return retained(resolveObservations(observations, evidence), today)
    .sort(
      (left, right) =>
        right.lastSeenDay.localeCompare(left.lastSeenDay) ||
        right.authorization.date.localeCompare(left.authorization.date) ||
        left.authorization.sourcePluggyId.localeCompare(right.authorization.sourcePluggyId),
    )
    .slice(0, MAX_HISTORY);
}

export function buildPendingCard(
  evidence: PluggyInvoiceEvidence | null,
  snapshot: unknown,
  now = new Date(),
): PendingCardView {
  if (!evidence?.pending) return { status: "unavailable", rows: [] };
  const currentDay = pluggyToday(now);
  const rows = retained(readHistory(snapshot), currentDay);
  return {
    status: evidence.pending.complete ? "complete" : "partial",
    rows: rows.map(({ authorization, lastSeenDay, status, posted }, index) => ({
      id: `authorization-${index + 1}`,
      description: authorization.description,
      day: authorization.date,
      amountCents: authorization.amountCents,
      lastSeenDay,
      status,
      ...(authorization.cardLast4 ? { cardLast4: authorization.cardLast4 } : {}),
      posted: posted && {
        description: posted.description,
        day: posted.date,
        amountCents: posted.amountCents,
        billId: posted.billId,
      },
    })),
  };
}
