import { pluggyToday } from "./statement";

const MAX_POSITIONS = 500;
const MAX_CENTS = 99_999_999_999_999;

export type PluggyInvestmentPosition = {
  id: string;
  itemId: string;
  name: string;
  type: string | null;
  balanceCents: number;
  valueDay: string;
  observedAt: string;
};

export type PluggyInvestmentItem = {
  itemId: string;
  status: "ready" | "partial" | "failed";
  collectedAt: string | null;
  positions: PluggyInvestmentPosition[];
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function cleanText(value: unknown, limit: number) {
  return typeof value === "string"
    ? value
        .replace(/[\p{Cc}\p{Cf}]/gu, " ")
        .trim()
        .slice(0, limit) || null
    : null;
}

function validProviderId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(value);
}

function referenceDay(value: unknown, today: string) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:$|T.+(?:Z|[+-]\d{2}:\d{2})$)/.test(value)) return null;
  const day = value.slice(0, 10);
  if (!Number.isFinite(Date.parse(value)) || !Number.isFinite(Date.parse(day)) || day > today) return null;
  return new Date(day).toISOString().slice(0, 10) === day ? day : null;
}

function observationTime(value: unknown, now: Date) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  const timestamp = new Date(value);
  return timestamp <= now ? timestamp.toJSON() : null;
}

function cents(value: unknown, rounded = false) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  const candidate = rounded ? value : Math.round(value * 100);
  return Number.isSafeInteger(candidate) && candidate <= MAX_CENTS ? candidate : null;
}

export function normalizePluggyInvestmentPositions(
  values: readonly unknown[],
  itemId: string,
  observedAt: Date,
): PluggyInvestmentItem {
  const today = pluggyToday(observedAt);
  const collectedAt = observedAt.toISOString();
  const positions = new Map<string, PluggyInvestmentPosition>();
  const conflicts = new Set<string>();
  let partial = false;

  for (const value of values) {
    const row = record(value);
    if (!row || typeof row.itemId !== "string" || row.itemId.toLowerCase() !== itemId.toLowerCase()) {
      partial = true;
      continue;
    }
    if (row.currencyCode !== "BRL" || row.status === "PENDING") continue;
    const balanceCents = cents(row.balance);
    const valueDay = referenceDay(row.date, today);
    const name = cleanText(row.name, 120);
    if (
      !validProviderId(row.id) ||
      balanceCents === null ||
      !valueDay ||
      !name ||
      (row.status === "TOTAL_WITHDRAWAL" && balanceCents !== 0)
    ) {
      partial = true;
      continue;
    }
    const id = `${itemId}:${row.id}`;
    const position = {
      id,
      itemId,
      name,
      type: cleanText(row.type, 60),
      balanceCents,
      valueDay,
      observedAt: collectedAt,
    };
    const prior = positions.get(id);
    if (!prior || valueDay > prior.valueDay) {
      positions.set(id, position);
      conflicts.delete(id);
    } else if (valueDay === prior.valueDay && balanceCents !== prior.balanceCents) {
      conflicts.add(id);
    }
  }

  const ordered = [...positions.values()]
    .filter(({ id }) => !conflicts.has(id))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return {
    itemId,
    collectedAt,
    status: partial || conflicts.size || ordered.length > MAX_POSITIONS ? "partial" : "ready",
    positions: ordered.slice(0, MAX_POSITIONS),
  };
}

export function readPluggyInvestmentPositions(
  value: unknown,
  clientId: string,
  itemIds: readonly string[],
  now = new Date(),
): { checkedAt: string | null; items: PluggyInvestmentItem[] } {
  const snapshot = record(value);
  if (snapshot?.clientId !== clientId || !Array.isArray(snapshot.items)) return { checkedAt: null, items: [] };
  const today = pluggyToday(now);
  const allowed = new Set(itemIds);
  const items = new Map<string, PluggyInvestmentItem>();

  for (const value of snapshot.items.slice(0, 5)) {
    const item = record(value);
    if (!item || typeof item.itemId !== "string" || !allowed.has(item.itemId) || !Array.isArray(item.positions))
      continue;
    const { itemId, status } = item;
    if (status !== "ready" && status !== "partial" && status !== "failed") continue;
    const positions = new Map<string, PluggyInvestmentPosition>();
    const conflicts = new Set<string>();
    for (const value of item.positions.slice(0, MAX_POSITIONS)) {
      const raw = record(value);
      const id = typeof raw?.id === "string" && raw.id.startsWith(`${itemId}:`) ? raw.id : null;
      const name = cleanText(raw?.name, 120);
      const valueDay = referenceDay(raw?.valueDay, today);
      const observedAt = observationTime(raw?.observedAt, now);
      const balanceCents = cents(raw?.balanceCents, true);
      if (
        !id ||
        !validProviderId(id.slice(itemId.length + 1)) ||
        raw?.itemId !== itemId ||
        !name ||
        !valueDay ||
        !observedAt ||
        balanceCents === null
      )
        continue;
      if (positions.has(id)) conflicts.add(id);
      positions.set(id, { id, itemId, name, type: cleanText(raw.type, 60), valueDay, observedAt, balanceCents });
    }
    const entries = [...positions.values()].filter(({ id }) => !conflicts.has(id));
    const validated = status === "ready" && entries.length !== item.positions.length ? "partial" : status;
    items.set(itemId, {
      itemId,
      status: validated,
      collectedAt: observationTime(item.collectedAt, now),
      positions: entries,
    });
  }
  return { checkedAt: observationTime(snapshot.checkedAt, now), items: [...items.values()] };
}
