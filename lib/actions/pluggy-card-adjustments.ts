"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { isoDay, parseDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { pluggyAllowedUser } from "@/lib/pluggy/connection";
import { readPluggyInvoiceEvidence, type PluggyInvoiceLine } from "@/lib/pluggy/invoice-evidence";
import { cardIdentityFilter, cardSourceVersion } from "@/lib/pluggy/sync-card";
import {
  cardInitialReviewedThrough,
  cardPendingReview,
  normalizeCardDescription,
  readReview,
} from "@/lib/pluggy/sync-review";
import { prisma } from "@/lib/prisma";

const MAX_CACHE_AGE = 24 * 60 * 60 * 1_000;
const MAX_CANDIDATES = 75;
const FEE_DATE_MARGIN_MS = 3 * 24 * 60 * 60 * 1_000;

type AdjustmentRequest = { cardId: string; billId: string; externalId: string };
type AdjustmentApproval = AdjustmentRequest & {
  version: string;
  originalExpenseId?: string;
  existingExpenseId?: string;
};
type AdjustmentKind = "refund" | "fee";
type AdjustmentLine = PluggyInvoiceLine & {
  adjustmentKind: AdjustmentKind;
  sourceVersion: string;
  amountCents: number;
};
type AdjustmentError =
  "adjustmentChanged" | "adjustmentUnavailable" | "adjustmentOriginal" | "adjustmentExceeds" | "adjustmentFailed";
type Result<T> = { ok: true; data: T } | { ok: false; error: string };

class AdjustmentFailure extends Error {
  constructor(readonly key: AdjustmentError) {
    super(key);
  }
}

function validId(value: unknown, max = 100): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= max && !/[\p{Cc}\p{Cf}]/u.test(value);
}

function validateRequest(input: AdjustmentRequest) {
  if (!validId(input?.cardId) || !validId(input?.billId) || !validId(input?.externalId, 255)) {
    throw new AdjustmentFailure("adjustmentUnavailable");
  }
}

function approvedLine(row: PluggyInvoiceLine): row is AdjustmentLine {
  return (
    row.kind === "adjustment" &&
    !!row.sourceVersion &&
    /^[\w-]{43}$/.test(row.sourceVersion) &&
    row.amountCents !== null &&
    ((row.adjustmentKind === "refund" && row.amountCents < 0) || (row.adjustmentKind === "fee" && row.amountCents > 0))
  );
}

async function readAdjustment(tx: Prisma.TransactionClient, userId: string, input: AdjustmentRequest) {
  validateRequest(input);
  const link = await tx.pluggyLink.findFirst({
    where: { userId, creditCardId: input.cardId, creditCard: { is: { userId, archivedAt: null } } },
    select: {
      id: true,
      itemId: true,
      providerAccountId: true,
      pendingReview: true,
      billReconciliationSnapshot: true,
      settings: { select: { itemIds: true } },
    },
  });
  if (!link?.settings.itemIds.includes(link.itemId)) throw new AdjustmentFailure("adjustmentUnavailable");
  const evidence = readPluggyInvoiceEvidence(link.billReconciliationSnapshot, link);
  const collectedAt = Date.parse(evidence?.collectedAt ?? "");
  const now = Date.now();
  if (!evidence || collectedAt > now || now - collectedAt > MAX_CACHE_AGE) {
    throw new AdjustmentFailure("adjustmentChanged");
  }
  const rows = evidence.rows.filter(({ externalId }) => externalId === input.externalId);
  const [line] = rows;
  if (rows.length !== 1 || line.billId !== input.billId || !approvedLine(line)) {
    throw new AdjustmentFailure("adjustmentUnavailable");
  }
  if (evidence.rows.some((row) => row !== line && row.sourcePluggyId === line.sourcePluggyId)) {
    throw new AdjustmentFailure("adjustmentChanged");
  }
  const version = createHash("sha256")
    .update(JSON.stringify([link.id, link.itemId, link.providerAccountId, input.cardId, line]))
    .digest("base64url");
  return { link, line, version };
}

async function adjustmentIdentity(tx: Prisma.TransactionClient, userId: string, cardId: string, line: AdjustmentLine) {
  const existing = await tx.pluggyCardTransaction.findMany({
    where: { creditCardId: cardId, ...cardIdentityFilter([line]) },
    select: {
      externalId: true,
      matchReason: true,
      cardExpenseId: true,
      cardExpense: { select: { userId: true, cardId: true, amount: true, adjustmentKind: true } },
    },
  });
  const [identity] = existing;
  if (
    existing.length > 1 ||
    (identity?.cardExpenseId &&
      (identity.cardExpense?.userId !== userId ||
        identity.cardExpense?.cardId !== cardId ||
        identity.cardExpense.amount.times(100).toNumber() !== line.amountCents ||
        (line.adjustmentKind === "refund" && identity.cardExpense.adjustmentKind !== "refund")))
  ) {
    throw new AdjustmentFailure("adjustmentChanged");
  }
  if (identity && !identity.cardExpenseId && identity.matchReason) {
    throw new AdjustmentFailure("adjustmentChanged");
  }
  return identity;
}

function searchableDescription(value: string) {
  return normalizeCardDescription(value)
    .replace(/\b(?:estorno|reembolso|devolucao|refund|credito)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function feeCandidateScope(userId: string, cardId: string, line: AdjustmentLine) {
  const day = parseDay(line.date).getTime();
  return {
    userId,
    cardId,
    adjustmentKind: null,
    amount: line.amountCents / 100,
    date: { gte: new Date(day - FEE_DATE_MARGIN_MS), lte: new Date(day + FEE_DATE_MARGIN_MS) },
    pluggyTransaction: { is: null },
  } satisfies Prisma.CardExpenseWhereInput;
}

async function feeCandidates(tx: Prisma.TransactionClient, userId: string, cardId: string, line: AdjustmentLine) {
  const expenses = await tx.cardExpense.findMany({
    where: feeCandidateScope(userId, cardId, line),
    select: { id: true, description: true, date: true },
    orderBy: [{ date: "desc" }, { id: "asc" }],
    take: MAX_CANDIDATES,
  });
  const sourceName = searchableDescription(line.description);
  const exact = expenses.filter(
    ({ description }) => sourceName.length >= 4 && searchableDescription(description) === sourceName,
  );
  return expenses.map(({ id, description, date }) => ({
    id,
    description,
    date: isoDay(date),
    amountCents: line.amountCents,
    availableCents: line.amountCents,
    suggested: exact.length === 1 && exact[0].id === id,
  }));
}

async function refundCandidates(tx: Prisma.TransactionClient, userId: string, cardId: string, line: AdjustmentLine) {
  const purchases = await tx.cardExpense.findMany({
    where: {
      userId,
      cardId,
      adjustmentKind: null,
      date: { lte: parseDay(line.date) },
      amount: { gte: Math.abs(line.amountCents) / 100 },
    },
    select: { id: true, date: true, description: true, amount: true },
    orderBy: [{ date: "desc" }, { id: "asc" }],
    take: MAX_CANDIDATES,
  });
  const refunds = purchases.length
    ? await tx.cardExpense.groupBy({
        by: ["originalExpenseId"],
        where: { userId, cardId, adjustmentKind: "refund", originalExpenseId: { in: purchases.map(({ id }) => id) } },
        _sum: { amount: true },
      })
    : [];
  const byId = new Map(refunds.map((row) => [row.originalExpenseId, row._sum.amount?.times(100).toNumber() ?? 0]));
  const sourceName = searchableDescription(line.description);
  const matching = purchases.filter(
    ({ description }) => sourceName.length >= 4 && searchableDescription(description) === sourceName,
  );
  const exactCandidate = matching.length === 1 ? matching[0].id : null;
  return purchases
    .flatMap(({ id, description, date, amount }) => {
      const amountCents = amount.times(100).toNumber();
      const availableCents = amountCents + (byId.get(id) ?? 0);
      return availableCents < Math.abs(line.amountCents)
        ? []
        : [{ id, description, date: isoDay(date), amountCents, availableCents, suggested: id === exactCandidate }];
    })
    .sort((left, right) => Number(right.suggested) - Number(left.suggested));
}

async function localizedFailure(error: unknown): Promise<{ ok: false; error: string }> {
  const t = await getTranslations("pluggyInvoices.errors");
  return { ok: false, error: t(error instanceof AdjustmentFailure ? error.key : "adjustmentFailed") };
}

export async function loadPluggyCardAdjustment(input: AdjustmentRequest): Promise<
  Result<{
    version: string;
    kind: AdjustmentKind;
    description: string;
    date: string;
    amountCents: number;
    alreadyLinked: boolean;
    candidates: Awaited<ReturnType<typeof refundCandidates>>;
  }>
> {
  const user = await pluggyAllowedUser();
  if (!user) return localizedFailure(new AdjustmentFailure("adjustmentUnavailable"));

  try {
    const { line, version } = await readAdjustment(prisma, user.id, input);
    const identity = await adjustmentIdentity(prisma, user.id, input.cardId, line);
    return {
      ok: true,
      data: {
        version,
        kind: line.adjustmentKind,
        description: line.description,
        date: line.date,
        amountCents: line.amountCents,
        alreadyLinked: Boolean(identity?.cardExpenseId),
        candidates: identity?.cardExpenseId
          ? []
          : await (line.adjustmentKind === "refund" ? refundCandidates : feeCandidates)(
              prisma,
              user.id,
              input.cardId,
              line,
            ),
      },
    };
  } catch (error) {
    return localizedFailure(error);
  }
}

async function verifyOriginal(
  tx: Prisma.TransactionClient,
  userId: string,
  input: AdjustmentApproval,
  line: AdjustmentLine,
) {
  if (line.adjustmentKind !== "refund") {
    if (input.originalExpenseId !== undefined) throw new AdjustmentFailure("adjustmentOriginal");
    return null;
  }
  if (input.existingExpenseId !== undefined) throw new AdjustmentFailure("adjustmentOriginal");
  if (!validId(input.originalExpenseId)) throw new AdjustmentFailure("adjustmentOriginal");
  const original = await tx.cardExpense.findFirst({
    where: {
      id: input.originalExpenseId,
      userId,
      cardId: input.cardId,
      adjustmentKind: null,
      date: { lte: parseDay(line.date) },
      amount: { gt: 0 },
    },
    select: { id: true, amount: true },
  });
  if (!original) throw new AdjustmentFailure("adjustmentOriginal");
  const previous = await tx.cardExpense.aggregate({
    where: { userId, cardId: input.cardId, originalExpenseId: original.id, adjustmentKind: "refund" },
    _sum: { amount: true },
  });
  const remaining = original.amount.times(100).toNumber() + (previous._sum.amount?.times(100).toNumber() ?? 0);
  if (remaining < -line.amountCents) throw new AdjustmentFailure("adjustmentExceeds");
  return original.id;
}

async function adjustmentExpense(
  tx: Prisma.TransactionClient,
  userId: string,
  input: AdjustmentApproval,
  line: AdjustmentLine,
) {
  const originalExpenseId = await verifyOriginal(tx, userId, input, line);
  if (input.existingExpenseId !== undefined) {
    if (!validId(input.existingExpenseId)) throw new AdjustmentFailure("adjustmentOriginal");
    const existing = await tx.cardExpense.findFirst({
      where: { id: input.existingExpenseId, ...feeCandidateScope(userId, input.cardId, line) },
      select: { id: true },
    });
    if (!existing) throw new AdjustmentFailure("adjustmentOriginal");
    return existing;
  }
  return tx.cardExpense.create({
    data: {
      userId,
      cardId: input.cardId,
      date: parseDay(line.date),
      description: line.description.slice(0, 80),
      amount: line.amountCents / 100,
      importOrigin: "pluggy",
      adjustmentKind: line.adjustmentKind,
      originalExpenseId,
    },
    select: { id: true },
  });
}

function adjustmentQueue(pendingReview: Prisma.JsonValue, line: AdjustmentLine, existingExternalId?: string) {
  const queued = readReview(pendingReview, "card");
  const aliases = new Set([line.externalId, `pluggy:${line.sourcePluggyId}`, existingExternalId]);
  const matching = queued.filter(
    ({ sourcePluggyId, externalId }) => aliases.has(externalId) || sourcePluggyId === line.sourcePluggyId,
  );
  if (
    matching.some(
      (row) => row.issue === "conflict" || row.issue === "missing" || cardSourceVersion(row) !== line.sourceVersion,
    )
  ) {
    throw new AdjustmentFailure("adjustmentChanged");
  }
  return matching.length ? queued.filter((row) => !matching.includes(row)) : null;
}

async function saveAdjustment(tx: Prisma.TransactionClient, userId: string, input: AdjustmentApproval) {
  const { link, line, version } = await readAdjustment(tx, userId, input);
  if (version !== input.version) throw new AdjustmentFailure("adjustmentChanged");
  const identity = await adjustmentIdentity(tx, userId, input.cardId, line);
  if (identity?.cardExpenseId) return { id: identity.cardExpenseId, alreadyLinked: true };

  const remaining = adjustmentQueue(link.pendingReview, line, identity?.externalId);
  const expense = await adjustmentExpense(tx, userId, input, line);
  const fields = {
    cardExpenseId: expense.id,
    sourceVersion: line.sourceVersion,
    sourcePluggyId: line.sourcePluggyId,
    matchReason: input.existingExpenseId ? "manual" : "created",
    linkedAt: new Date(),
  };
  if (identity) {
    await tx.pluggyCardTransaction.update({
      where: { creditCardId_externalId: { creditCardId: input.cardId, externalId: identity.externalId } },
      data: fields,
    });
  } else {
    await tx.pluggyCardTransaction.create({
      data: { creditCardId: input.cardId, externalId: line.externalId, ...fields },
    });
  }
  if (remaining) {
    await tx.pluggyLink.update({
      where: { id: link.id },
      data: { pendingReview: cardPendingReview(remaining, cardInitialReviewedThrough(link.pendingReview)) },
    });
  }
  return { id: expense.id, alreadyLinked: false };
}

export async function approvePluggyCardAdjustment(
  input: AdjustmentApproval,
): Promise<Result<{ id: string; alreadyLinked: boolean }>> {
  const user = await pluggyAllowedUser();
  if (!user) return localizedFailure(new AdjustmentFailure("adjustmentUnavailable"));

  for (let attempt = 0; ; attempt++) {
    try {
      const result = await prisma.$transaction((tx) => saveAdjustment(tx, user.id, input), {
        isolationLevel: "Serializable",
        timeout: 15_000,
      });
      revalidatePath("/", "layout");
      return { ok: true, data: result };
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? error.code : null;
      if (attempt === 2 || (code !== "P2034" && code !== "P2002")) return localizedFailure(error);
    }
  }
}
