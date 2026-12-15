import { createHash } from "node:crypto";
import type { PluggyInvestmentMovement } from "./investment-movements";

const DAY_MS = 86_400_000;
export const INVESTMENT_MATCH_DAYS = 3;
export const MAX_INVESTMENT_MOVEMENTS = 2_000;

type MovementScope = { itemId: string; investmentId: string; clientId: string };
type MovementCache = { checkedAt: string; partial: boolean; movements: PluggyInvestmentMovement[] };
type TransactionEvidence = {
  id: string;
  day: string;
  amountCents: number;
  accountId: string;
  hasCofrinho?: boolean;
  hasTransferGroup?: boolean;
  hasSubscription?: boolean;
  settlesDebt?: boolean;
};

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function dateValue(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return new Date(value).toJSON()?.slice(0, 10) === value ? value : null;
}

function validCents(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 99_999_999_999_999;
}

export function readInvestmentMovements(value: unknown, scope: MovementScope): MovementCache | null {
  const cache = record(value);
  if (
    !cache ||
    cache.version !== 1 ||
    cache.clientId !== scope.clientId ||
    cache.itemId !== scope.itemId ||
    cache.investmentId !== scope.investmentId ||
    typeof cache.checkedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T/.test(cache.checkedAt) ||
    !Number.isFinite(Date.parse(cache.checkedAt)) ||
    !Array.isArray(cache.movements)
  )
    return null;

  const seen = new Map<string, PluggyInvestmentMovement>();
  const conflicts = new Set<string>();
  let partial = cache.partial !== false || cache.movements.length > MAX_INVESTMENT_MOVEMENTS;
  for (const raw of cache.movements.slice(0, MAX_INVESTMENT_MOVEMENTS)) {
    const row = record(raw);
    const day = dateValue(row?.day);
    const cashCents = validCents(row?.cashCents) ? row.cashCents : null;
    if (
      !row ||
      !day ||
      typeof row.id !== "string" ||
      !/^[\w-]{1,180}$/.test(row.id) ||
      !validCents(row.grossCents) ||
      (cashCents === null
        ? row.cashCents !== null || row.cashSource !== null
        : row.cashSource !== "net" && (row.cashSource !== "grossNoFees" || cashCents !== row.grossCents)) ||
      (row.kind !== "contribution" && row.kind !== "redemption" && row.kind !== "income" && row.kind !== "maturity")
    ) {
      partial = true;
      continue;
    }
    const cashSource = row.cashSource as PluggyInvestmentMovement["cashSource"];
    const movement = {
      id: row.id,
      day,
      kind: row.kind,
      grossCents: row.grossCents,
      cashCents,
      cashSource,
      description:
        typeof row.description === "string"
          ? row.description
              .replace(/[\p{Cc}\p{Cf}]/gu, " ")
              .trim()
              .slice(0, 200) || null
          : null,
    } satisfies PluggyInvestmentMovement;
    const prior = seen.get(movement.id);
    if (prior && JSON.stringify(prior) !== JSON.stringify(movement)) conflicts.add(movement.id);
    seen.set(movement.id, movement);
  }
  return {
    checkedAt: cache.checkedAt,
    partial: partial || conflicts.size > 0,
    movements: [...seen.values()].filter(({ id }) => !conflicts.has(id)),
  };
}

export function investmentMovementsCache(scope: MovementScope, value: MovementCache) {
  return { version: 1, clientId: scope.clientId, itemId: scope.itemId, investmentId: scope.investmentId, ...value };
}

export function investmentMovementVersion(scope: MovementScope, movement: PluggyInvestmentMovement) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        scope.clientId,
        scope.itemId,
        scope.investmentId,
        movement.id,
        movement.day,
        movement.kind,
        movement.grossCents,
        movement.cashCents,
        movement.cashSource,
        movement.description,
      ]),
    )
    .digest("base64url");
}

export function investmentMovementSignedCash(movement: PluggyInvestmentMovement) {
  if (!validCents(movement.cashCents)) return null;
  if (
    movement.cashSource !== "net" &&
    (movement.cashSource !== "grossNoFees" || movement.grossCents !== movement.cashCents)
  )
    return null;
  return movement.kind === "contribution" ? -movement.cashCents : movement.cashCents;
}

function dateDistance(left: string, right: string) {
  return Math.abs(Date.parse(left) - Date.parse(right)) / DAY_MS;
}

export function matchesInvestmentMovement(movement: PluggyInvestmentMovement, transaction: TransactionEvidence) {
  return (
    !transaction.hasCofrinho &&
    !transaction.hasTransferGroup &&
    !transaction.hasSubscription &&
    !transaction.settlesDebt &&
    investmentMovementSignedCash(movement) === transaction.amountCents &&
    dateDistance(movement.day, transaction.day) <= INVESTMENT_MATCH_DAYS
  );
}

export function savedInvestmentMatchId(
  match: MovementScope & {
    holdingId: string;
    movementId: string;
    transactionId: string;
  },
) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        match.holdingId,
        match.clientId,
        match.itemId,
        match.investmentId,
        match.movementId,
        match.transactionId,
      ]),
    )
    .digest("base64url");
}

export function investmentMovementCandidates<T extends TransactionEvidence>(
  movement: PluggyInvestmentMovement,
  transactions: T[],
) {
  return transactions
    .filter((transaction) => matchesInvestmentMovement(movement, transaction))
    .sort(
      (left, right) =>
        dateDistance(movement.day, left.day) - dateDistance(movement.day, right.day) || left.id.localeCompare(right.id),
    );
}
