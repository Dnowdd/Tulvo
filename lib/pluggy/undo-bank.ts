import "server-only";

import { createHash } from "node:crypto";
import { isoDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { undoHash, type PluggyUndoEntry, type PluggyUndoInspection } from "./sync-undo";

const MAX_BALANCE_CENTS = BigInt(99_999_999_999_999);

function bankFingerprint(externalId: string) {
  return createHash("sha256")
    .update(JSON.stringify(["bank-id-v1", externalId]))
    .digest("hex");
}

function decimalCents(amount: Prisma.Decimal) {
  return BigInt(amount.times(100).toFixed(0));
}

function decimalAmount(cents: bigint) {
  const signed = cents < 0 ? "-" : "";
  const digits = String(cents < 0 ? -cents : cents).padStart(3, "0");
  return `${signed}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

function exactIdentity(accountId: string, entry: PluggyUndoEntry) {
  return {
    accountId,
    transactionId: entry.id,
    fingerprint: bankFingerprint(entry.externalId),
    externalId: entry.externalId,
    origin: "pluggy",
  };
}

export async function inspectBankUndo(
  tx: Prisma.TransactionClient,
  userId: string,
  bankAccountId: string,
  entries: PluggyUndoEntry[],
  run: { startedAt: Date; finishedAt: Date },
) {
  const result = new Map<string, PluggyUndoInspection>();
  if (!entries.length) return result;

  const account = await tx.bankAccount.findFirst({
    where: { id: bankAccountId, userId, archivedAt: null },
    select: { balance: true },
  });
  if (!account) {
    for (const entry of entries) result.set(entry.key, { reason: "missing", state: "account" });
    return result;
  }

  const ids = [...new Set(entries.map(({ id }) => id))];
  const externalIds = [...new Set(entries.map(({ externalId }) => externalId))];
  const [transactions, debts, ignored] = await Promise.all([
    tx.transaction.findMany({
      where: { id: { in: ids }, userId, accountId: bankAccountId },
      select: {
        id: true,
        description: true,
        notes: true,
        amount: true,
        date: true,
        kind: true,
        transferGroupId: true,
        categoryId: true,
        merchantId: true,
        createdAt: true,
        updatedAt: true,
        cofrinhoMovement: { select: { id: true } },
        subscriptionCharge: { select: { id: true } },
        investmentMovementMatch: { select: { transactionId: true } },
        statementImportIdentities: {
          select: { accountId: true, fingerprint: true, externalId: true, origin: true, sourceBalanceCents: true },
        },
      },
    }),
    tx.debt.findMany({
      where: { userId, settleTransactionId: { in: ids } },
      select: { settleTransactionId: true },
    }),
    tx.pluggyBankIgnored.findMany({
      where: { bankAccountId, externalId: { in: externalIds } },
      select: { externalId: true },
    }),
  ]);
  const byId = new Map(transactions.map((item) => [item.id, item]));
  const debtIds = new Set(debts.map(({ settleTransactionId }) => settleTransactionId));
  const ignoredIds = new Set(ignored.map(({ externalId }) => externalId));

  for (const entry of entries) {
    const transaction = byId.get(entry.id);
    if (ignoredIds.has(entry.externalId)) {
      result.set(entry.key, { reason: "already_undone", state: "ignored" });
      continue;
    }
    if (!transaction) {
      result.set(entry.key, { reason: "missing", state: "transaction" });
      continue;
    }
    const expected = exactIdentity(bankAccountId, entry);
    const identities = transaction.statementImportIdentities;
    const identity = identities.find(
      (item) =>
        item.accountId === expected.accountId &&
        item.fingerprint === expected.fingerprint &&
        item.externalId === expected.externalId &&
        item.origin === expected.origin,
    );
    if (!identity) {
      result.set(entry.key, { reason: "identity_changed", state: "identity" });
      continue;
    }
    if (entry.status === "matched") {
      result.set(entry.key, { reason: null, state: undoHash([expected, identity.sourceBalanceCents?.toString()]) });
      continue;
    }

    const amount = decimalCents(transaction.amount);
    const hasDebt = debtIds.has(transaction.id);
    const dependent =
      transaction.transferGroupId ||
      transaction.kind === "MOVIMENTACAO" ||
      transaction.cofrinhoMovement ||
      transaction.subscriptionCharge ||
      transaction.investmentMovementMatch ||
      hasDebt;
    const changed =
      transaction.createdAt < run.startedAt ||
      transaction.createdAt > run.finishedAt ||
      transaction.updatedAt < run.startedAt ||
      transaction.updatedAt > run.finishedAt ||
      transaction.kind !== (entry.amountCents > 0 ? "ENTRADA" : "SAIDA") ||
      amount !== BigInt(entry.amountCents) ||
      isoDay(transaction.date) !== entry.date ||
      transaction.description.replace(/\s+/g, " ").trim() !== entry.description ||
      transaction.notes !== null;
    const reason = dependent ? "dependent" : identities.length !== 1 ? "identity_changed" : changed ? "changed" : null;
    const state = undoHash([
      expected,
      identity.sourceBalanceCents?.toString(),
      account.balance.toString(),
      transaction.createdAt,
      transaction.updatedAt,
      transaction.categoryId,
      transaction.merchantId,
      transaction.description,
      transaction.notes,
      transaction.date,
      transaction.kind,
      amount.toString(),
    ]);
    result.set(entry.key, { reason, state });
  }

  return result;
}

export async function applyBankUndo(
  tx: Prisma.TransactionClient,
  userId: string,
  bankAccountId: string,
  entries: PluggyUndoEntry[],
) {
  if (!entries.length) return;
  const created = entries.filter(({ status }) => status === "created");
  if (created.length) {
    const account = await tx.bankAccount.findFirst({
      where: { id: bankAccountId, userId, archivedAt: null },
      select: { balance: true },
    });
    if (!account) throw new Error("Pluggy bank undo account changed");
    const reversed = created.reduce((total, entry) => total + BigInt(entry.amountCents), BigInt(0));
    const projected = decimalCents(account.balance) - reversed;
    if (projected > MAX_BALANCE_CENTS || projected < -MAX_BALANCE_CENTS) {
      throw new Error("Pluggy bank undo balance overflow");
    }
    if (reversed !== BigInt(0)) {
      await tx.bankAccount.update({
        where: { id: bankAccountId, userId, archivedAt: null },
        data: { balance: decimalAmount(projected) },
      });
    }
  }

  const detached = await tx.statementImportIdentity.deleteMany({
    where: { OR: entries.map((entry) => exactIdentity(bankAccountId, entry)) },
  });
  if (detached.count !== entries.length) throw new Error("Pluggy bank undo identity changed");
  if (created.length) {
    const removed = await tx.transaction.deleteMany({
      where: {
        id: { in: created.map(({ id }) => id) },
        userId,
        accountId: bankAccountId,
        investmentMovementMatch: null,
      },
    });
    if (removed.count !== created.length) throw new Error("Pluggy bank undo transaction changed");
  }
  await tx.pluggyBankIgnored.createMany({
    data: entries.map(({ externalId }) => ({ bankAccountId, externalId })),
  });
}
