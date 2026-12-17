import "server-only";

import { createHash } from "node:crypto";
import { isoDay, parseDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { cardSourceVersion } from "./card-source-version";
import { normalizeCardDescription, type CardReviewRow, type FetchedCardRow } from "./sync-review";

export { cardSourceVersion } from "./card-source-version";

const DAY = 86_400_000;

type Expense = { id: string; description: string; date: Date; amount: Prisma.Decimal };
type CardCandidate = Expense & { pluggyTransaction: { externalId: string } | null };
type CardIdentity = {
  externalId: string;
  cardExpenseId: string | null;
  sourceVersion: string | null;
  sourcePluggyId: string | null;
  cardExpense: { amount: Prisma.Decimal } | null;
};

const NOTICE_VERSION_PREFIX = "notice:";

export function isCardNoticeVersion(value: string | null) {
  return value?.startsWith(NOTICE_VERSION_PREFIX) ?? false;
}

export function cardNoticeVersion(row: CardReviewRow) {
  return NOTICE_VERSION_PREFIX + cardSourceVersion(row);
}

export function isCardReviewMatch(row: CardReviewRow, expense: Expense) {
  return (
    row.amountCents === Math.round(expense.amount.toNumber() * 100) &&
    Math.abs(Date.parse(row.date) - expense.date.getTime()) <= 3 * DAY
  );
}

export function cardReviewEntry(row: CardReviewRow, available: CardCandidate[]) {
  return {
    externalId: row.externalId,
    version: cardReviewVersion(row),
    description: row.description,
    date: row.date,
    amount: row.amountCents / 100,
    issue: row.issue,
    candidates: row.issue
      ? []
      : available
          .filter((expense) => !expense.pluggyTransaction && isCardReviewMatch(row, expense))
          .slice(0, 8)
          .map(({ id, date, description }) => ({ id, date: isoDay(date), description })),
  };
}

export function cardReviewVersion(row: CardReviewRow) {
  return createHash("sha256")
    .update(JSON.stringify([row.externalId, row.date, row.amountCents, row.description, row.issue, row.sourceVersion]))
    .digest("base64url");
}

export async function getCardReviewCandidates(
  tx: Prisma.TransactionClient,
  userId: string,
  cardId: string,
  rows: CardReviewRow[],
) {
  if (!rows.length) return [];
  const dates = rows.map(({ date }) => parseDay(date).getTime());

  return tx.cardExpense.findMany({
    where: {
      userId,
      cardId,
      date: { gte: new Date(Math.min(...dates) - 3 * DAY), lte: new Date(Math.max(...dates) + 3 * DAY) },
    },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    select: {
      id: true,
      description: true,
      date: true,
      amount: true,
      pluggyTransaction: { select: { externalId: true } },
    },
  });
}

export function cardIdentityFilter(rows: { externalId: string; sourcePluggyId?: string }[]) {
  const pluggyIds = [...new Set(rows.flatMap(({ sourcePluggyId }) => (sourcePluggyId ? [sourcePluggyId] : [])))];
  const externalIds = [
    ...new Set([...rows.map(({ externalId }) => externalId), ...pluggyIds.map((id) => `pluggy:${id}`)]),
  ];
  return { OR: [{ externalId: { in: externalIds } }, { sourcePluggyId: { in: pluggyIds } }] };
}

function reviewable(row: FetchedCardRow): CardReviewRow {
  const { externalId, date, description, amountCents, issue, pluggyId } = row;
  return {
    externalId,
    date,
    description,
    amountCents,
    sourcePluggyId: pluggyId,
    sourceVersion: cardSourceVersion(row),
    ...(issue ? { issue } : {}),
  };
}

function sharesPurchase(left: CardReviewRow, right: CardReviewRow) {
  const sameName = normalizeCardDescription(left.description) === normalizeCardDescription(right.description);
  const days = Math.abs(Date.parse(left.date) - Date.parse(right.date)) / DAY;
  return (
    (sameName && days <= 3) ||
    (left.amountCents === right.amountCents && (days === 0 || (right.issue === "refund" && days <= 3)))
  );
}

function automaticCandidate(row: CardReviewRow, candidates: CardCandidate[]) {
  const name = normalizeCardDescription(row.description);
  const nearby = candidates.filter(
    (expense) =>
      isCardReviewMatch(row, expense) ||
      (Math.abs(Date.parse(row.date) - expense.date.getTime()) <= 3 * DAY &&
        name === normalizeCardDescription(expense.description)),
  );
  if (!nearby.length) return { row, expenseId: null };
  const [expense] = nearby;
  if (
    nearby.length === 1 &&
    !expense.pluggyTransaction &&
    Date.parse(row.date) === expense.date.getTime() &&
    isCardReviewMatch(row, expense) &&
    name === normalizeCardDescription(expense.description)
  ) {
    return { row, expenseId: expense.id };
  }
  return null;
}

export function unmatchedCardReviewIds(rows: CardReviewRow[], candidates: CardCandidate[], selected = rows) {
  return new Set(
    selected
      .filter((row) => {
        if (row.issue || row.amountCents <= 0 || automaticCandidate(row, candidates)?.expenseId !== null) return false;
        return !rows.some(
          (other) =>
            other !== row &&
            (other.externalId === row.externalId ||
              (row.sourcePluggyId && other.sourcePluggyId === row.sourcePluggyId) ||
              (row.amountCents === other.amountCents && sharesPurchase(row, other))),
        );
      })
      .map(({ externalId }) => externalId),
  );
}

function reportedPurchases(current: FetchedCardRow[], identitiesFor: (row: FetchedCardRow) => CardIdentity[]) {
  const seen = new Set<FetchedCardRow>();
  const visitedAliases = new Set<string>();
  const byAlias = new Map<string, FetchedCardRow[]>();
  const posted = current.filter((row) => row.posted);

  function aliases(row: FetchedCardRow) {
    return new Set([
      row.externalId,
      `pluggy:${row.pluggyId}`,
      ...identitiesFor(row).map(({ externalId }) => externalId),
    ]);
  }

  for (const row of posted) {
    for (const alias of aliases(row)) {
      const existing = byAlias.get(alias);
      if (existing) existing.push(row);
      else byAlias.set(alias, [row]);
    }
  }

  const groups: FetchedCardRow[][] = [];
  for (const row of posted) {
    if (seen.has(row)) continue;
    seen.add(row);
    const group = [row];
    groups.push(group);
    for (const purchase of group) {
      for (const alias of aliases(purchase)) {
        if (visitedAliases.has(alias)) continue;
        visitedAliases.add(alias);
        for (const related of byAlias.get(alias) ?? []) {
          if (seen.has(related)) continue;
          seen.add(related);
          group.push(related);
        }
      }
    }
  }
  return groups;
}

export function planCardSync({
  previous,
  current,
  identities,
  candidates,
  autoAfter,
  paidThrough,
  completeWindow,
}: {
  previous: CardReviewRow[];
  current: FetchedCardRow[];
  identities: CardIdentity[];
  candidates: CardCandidate[];
  autoAfter: string | null;
  paidThrough: string | null;
  completeWindow: { firstDay: string; lastDay: string } | null;
}) {
  const byExternal = new Map(identities.map((identity) => [identity.externalId, identity]));
  const byPluggyId = new Map(identities.map((identity) => [identity.sourcePluggyId, identity]));
  const oldByExternal = new Map(previous.map((row) => [row.externalId, row]));
  const oldByPluggyId = new Map(previous.filter((row) => row.sourcePluggyId).map((row) => [row.sourcePluggyId, row]));
  const pending = new Map(
    previous.map((row) => {
      const missing = completeWindow && row.date >= completeWindow.firstDay && row.date <= completeWindow.lastDay;
      return [row.externalId, missing ? { ...row, issue: "missing" as const } : row] as const;
    }),
  );
  const automatic: { row: CardReviewRow; expenseId: string | null }[] = [];
  const known = new Map<string, { row: CardReviewRow; expenseId: string }>();
  const baseline: { externalId: string; row: CardReviewRow }[] = [];

  function identitiesFor(row: FetchedCardRow) {
    return [
      byExternal.get(row.externalId),
      byPluggyId.get(row.pluggyId),
      byExternal.get(`pluggy:${row.pluggyId}`),
    ].filter((identity) => identity !== undefined);
  }

  for (const variants of reportedPurchases(current, identitiesFor)) {
    const resolved = variants.flatMap((row) => identitiesFor(row).map((identity) => ({ row, identity })));
    resolved.sort((left, right) => left.identity.externalId.localeCompare(right.identity.externalId));
    const fetched = resolved[0]?.row ?? variants.find((row) => row.externalId.startsWith("provider:")) ?? variants[0];
    const identity = resolved[0]?.identity;
    if (identity) pending.delete(identity.externalId);
    const old = variants.some((variant) => {
      return oldByExternal.has(variant.externalId) || oldByPluggyId.has(variant.pluggyId);
    });
    for (const variant of variants) {
      const prior = oldByExternal.get(variant.externalId) ?? oldByPluggyId.get(variant.pluggyId);
      if (prior) pending.delete(prior.externalId);
    }
    let row = reviewable(fetched);
    if (identity) row = { ...row, externalId: identity.externalId };
    const versions = new Set(variants.map(cardSourceVersion));
    if (
      versions.size > 1 ||
      variants.some(({ pluggyId }) => pluggyId !== fetched.pluggyId) ||
      resolved.some(({ identity: resolvedIdentity }) => resolvedIdentity.externalId !== identity?.externalId)
    ) {
      row = {
        ...row,
        issue: "conflict",
        ...(identity?.sourcePluggyId ? { sourcePluggyId: identity.sourcePluggyId } : {}),
        sourceVersion: createHash("sha256")
          .update(
            JSON.stringify(
              [...new Set(variants.map((variant) => [variant.pluggyId, cardSourceVersion(variant)].join(":")))].sort(),
            ),
          )
          .digest("base64url"),
      };
      if (identity && !identity.sourcePluggyId) delete row.sourcePluggyId;
    }
    if (identity) {
      if (identity.cardExpenseId) known.set(identity.externalId, { row, expenseId: identity.cardExpenseId });
      if (!identity.cardExpenseId && isCardNoticeVersion(identity.sourceVersion)) {
        if (!row.issue || identity.sourceVersion !== cardNoticeVersion(row)) pending.set(row.externalId, row);
        continue;
      }
      if (identity.sourceVersion === row.sourceVersion && (identity.sourcePluggyId === row.sourcePluggyId || row.issue))
        continue;
      if (identity.sourceVersion === row.sourceVersion && !row.issue) {
        baseline.push({ externalId: identity.externalId, row });
        continue;
      }
      if (!identity.sourceVersion && !row.issue) {
        if (identity.cardExpense && Math.round(identity.cardExpense.amount.toNumber() * 100) !== row.amountCents) {
          pending.set(row.externalId, { ...row, issue: "change" });
          continue;
        }
        baseline.push({ externalId: identity.externalId, row });
        continue;
      }
      pending.set(row.externalId, { ...row, issue: row.issue ?? "change" });
      continue;
    }

    const action =
      completeWindow &&
      autoAfter &&
      row.date > autoAfter &&
      fetched.autoEligible &&
      !row.issue &&
      !old &&
      !current.some(
        (other) =>
          other.externalId !== fetched.externalId &&
          (other.pluggyId === fetched.pluggyId || sharesPurchase(row, other)),
      ) &&
      !previous.some((other) => sharesPurchase(row, other))
        ? automaticCandidate(row, candidates)
        : null;
    if (action && (action.expenseId || !paidThrough || row.date > paidThrough)) automatic.push(action);
    else pending.set(row.externalId, row);
  }
  const rows = [...pending.values()].sort((left, right) => left.date.localeCompare(right.date));
  return { rows, automatic, baseline, alreadyPresent: known.size, known: [...known.values()] };
}
