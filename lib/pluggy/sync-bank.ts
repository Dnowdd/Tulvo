import "server-only";

import { randomUUID } from "node:crypto";
import { isoDay, parseDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { attachRuleTags } from "@/lib/import-rules/apply-tags";
import { matchImportRules, type ImportRule } from "@/lib/import-rules/match";
import { incrementAccountBalances } from "@/lib/ledger-write";
import { guessMerchant, type MerchantCandidate } from "@/lib/merchants/match";
import { parseStatementCsv } from "@/lib/statement-csv";
import { identifyStatementRows } from "@/lib/statement-identity";
import { MAX_STATEMENT_BYTES, MAX_STATEMENT_ROWS, statementDescription } from "@/lib/statement-import-types";
import { matchStatementRows, recordedStatementDescription } from "@/lib/statement-match";
import { pluggyAmountInBrl, pluggyStatementCsv, type PluggyTransaction } from "./statement";
import { needsBankReview, strongBankOverlapMatches } from "./bank-reconciliation";
import { bankReviewCsv, mergeReview, possibleInvoicePayment, readReview, type BankReviewRow } from "./sync-review";

const DAY = 86_400_000;
const MAX_BALANCE_CENTS = 99_999_999_999_999;

export type BankSyncHistoryEntry = Pick<BankReviewRow, "externalId" | "date" | "description" | "amountCents"> &
  ({ status: "created" | "matched" | "known"; transactionId: string } | { status: "review"; transactionId?: never });

export function parsePluggyBankRows(transactions: PluggyTransaction[], firstDay: string, lastDay: string) {
  const { csv, count } = pluggyStatementCsv(
    transactions.filter((tx) => Math.round(Math.abs(pluggyAmountInBrl(tx) ?? 0) * 100) > 0),
  );
  if (!count) return [];
  const parsed = parseStatementCsv(new TextEncoder().encode(csv));
  const identified = identifyStatementRows(parsed.rows);
  if (
    parsed.issues.length ||
    identified.issues.some(({ code }) => code !== "idRepeated") ||
    identified.rows.some(({ externalId }) => !externalId)
  ) {
    throw new Error("Invalid Pluggy statement");
  }
  return identified.rows.flatMap((row) => {
    if (!row.externalId || row.date < firstDay || row.date > lastDay) return [];
    return [{ ...row, externalId: row.externalId }];
  });
}

function reviewRow(
  { externalId, date, description, detail, amountCents }: BankReviewRow,
  invoicePayment: boolean,
  manualReview = false,
): BankReviewRow {
  return {
    externalId,
    date,
    description,
    detail,
    amountCents,
    ...(invoicePayment ? { invoicePayment: true } : {}),
    ...(manualReview ? { manualReview: true } : {}),
  };
}

function reviewBatch(rows: BankReviewRow[], previous: BankReviewRow[]) {
  const blocked = rows.length > MAX_STATEMENT_ROWS || Buffer.byteLength(bankReviewCsv(rows)) > MAX_STATEMENT_BYTES;
  return { added: 0, rows: blocked ? previous : rows, blocked };
}

function historyDetails(row: BankReviewRow) {
  return {
    externalId: row.externalId,
    date: row.date,
    description: statementDescription(row),
    amountCents: row.amountCents,
  };
}

function reviewHistory(rows: BankReviewRow[]): BankSyncHistoryEntry[] {
  return rows.map((row) => ({ ...historyDetails(row), status: "review" }));
}

export async function syncBankLedger(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string;
    user: { id: string; name: string };
    rows: ReturnType<typeof parsePluggyBankRows>;
    previousReview: unknown;
    transactions: PluggyTransaction[];
    merchants: MerchantCandidate[];
    rules?: ImportRule[];
    stageOnly?: boolean;
    holdFetchedForReview?: boolean;
    holdPreviousForReview?: boolean;
  },
) {
  const {
    accountId,
    user,
    rows: fetched,
    previousReview,
    transactions,
    merchants,
    rules = [],
    stageOnly,
    holdFetchedForReview,
    holdPreviousForReview,
  } = input;
  const previous = readReview(previousReview, "bank");
  const heldIds = new Set(
    previous
      .filter(({ manualReview }) => holdPreviousForReview || manualReview === true)
      .map(({ externalId }) => externalId),
  );
  if (holdFetchedForReview) {
    for (const { externalId } of fetched) heldIds.add(externalId);
  }
  const paymentIds = new Set(
    previous.filter(({ invoicePayment }) => invoicePayment).map(({ externalId }) => externalId),
  );
  for (const transaction of transactions) {
    if (possibleInvoicePayment(transaction.description, transaction.operationType)) paymentIds.add(transaction.id);
  }
  const allIds = [...new Set([...previous.map((row) => row.externalId), ...fetched.map((row) => row.externalId)])];
  const [account, ignored, identities] = await Promise.all([
    tx.bankAccount.findFirst({
      where: { id: accountId, userId: user.id, archivedAt: null },
      select: { balance: true },
    }),
    tx.pluggyBankIgnored.findMany({
      where: { bankAccountId: accountId, externalId: { in: allIds } },
      select: { externalId: true },
    }),
    tx.statementImportIdentity.findMany({
      where: { accountId, transaction: { userId: user.id, accountId }, externalId: { in: allIds } },
      select: { externalId: true, transactionId: true },
    }),
  ]);
  if (!account) throw new Error("Inactive account");

  const saved = new Map(
    identities.flatMap(({ externalId, transactionId }) => (externalId ? [[externalId, transactionId] as const] : [])),
  );
  const alreadyHandled = new Set([...saved.keys(), ...ignored.map(({ externalId }) => externalId)]);
  const fresh = new Map(fetched.map((row) => [row.externalId, row]));
  const known: BankSyncHistoryEntry[] = [...fresh.values()].flatMap((row) => {
    const transactionId = saved.get(row.externalId);
    return transactionId ? [{ ...historyDetails(row), status: "known", transactionId }] : [];
  });
  const changed: BankSyncHistoryEntry[] = [];
  let alreadyPresent = known.length;
  const combined = mergeReview(previous, fetched, new Set());
  if (stageOnly) {
    const pending = combined
      .filter(({ externalId }) => !alreadyHandled.has(externalId))
      .map((row) => reviewRow(row, paymentIds.has(row.externalId), heldIds.has(row.externalId)));
    const batch = reviewBatch(pending, previous);
    return { ...batch, alreadyPresent, entries: [...known, ...reviewHistory(batch.rows)] };
  }
  const held = combined
    .filter(({ externalId }) => heldIds.has(externalId) && !alreadyHandled.has(externalId))
    .map((row) => reviewRow(row, paymentIds.has(row.externalId), true));
  const rows = identifyStatementRows(
    combined
      .filter(({ externalId }) => saved.has(externalId) || !alreadyHandled.has(externalId))
      .map((row, index) => ({
        ...row,
        line: index + 1,
        category: fresh.get(row.externalId)?.category ?? null,
        balanceCents: fresh.get(row.externalId)?.balanceCents ?? null,
      })),
  ).rows;
  if (!rows.length) {
    const pending = reviewBatch(held, previous);
    return { ...pending, alreadyPresent, entries: [...known, ...reviewHistory(pending.rows)] };
  }

  const dates = rows.map(({ date }) => parseDay(date).getTime());
  const [ledger, categories] = await Promise.all([
    tx.transaction.findMany({
      where: {
        userId: user.id,
        account: { archivedAt: null },
        date: { gte: new Date(Math.min(...dates) - 3 * DAY), lte: new Date(Math.max(...dates) + 3 * DAY) },
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        accountId: true,
        date: true,
        description: true,
        categoryId: true,
        amount: true,
        kind: true,
        cofrinhoMovement: { select: { id: true } },
        statementImportIdentities: {
          select: { externalId: true, origin: true, sourceBalanceCents: true, sourceDescription: true },
        },
      },
    }),
    tx.category.findMany({ where: { userId: user.id }, select: { id: true, name: true, kind: true } }),
  ]);
  const matchingRows = rows.map((row) => ({
    ...row,
    existingId: row.externalId ? (saved.get(row.externalId) ?? null) : null,
    canLinkPriorImport: true,
  }));
  const matchingLedger = ledger.map((entry) => ({
    id: entry.id,
    accountId: entry.accountId,
    date: isoDay(entry.date),
    description: entry.description,
    comparisonDescription: recordedStatementDescription(entry.statementImportIdentities),
    categoryId: entry.categoryId,
    amountCents: Math.round(entry.amount.toNumber() * 100),
    isTransfer: entry.kind === "MOVIMENTACAO" || Boolean(entry.cofrinhoMovement),
    hasStatementIdentity: Boolean(entry.statementImportIdentities.length),
    identities: entry.statementImportIdentities,
  }));
  const matches = matchStatementRows(matchingRows, matchingLedger, categories, accountId, user.name);
  const invoicePayments = new Set(
    rows
      .filter(
        (row) =>
          (row.externalId !== null && paymentIds.has(row.externalId)) ||
          possibleInvoicePayment(row.description) ||
          possibleInvoicePayment(row.detail ?? ""),
      )
      .map(({ line }) => line),
  );
  const overlaps = strongBankOverlapMatches(
    matchingRows,
    matches,
    matchingLedger,
    accountId,
    "pluggy",
    invoicePayments,
  );
  const review = [...held];
  const entries: Prisma.TransactionCreateManyInput[] = [];
  const ruleTags = new Map<string, string[]>();
  const newIdentities: Prisma.StatementImportIdentityCreateManyInput[] = [];
  let balanceDelta = 0;

  rows.forEach((row, index) => {
    if (!row.externalId || alreadyHandled.has(row.externalId) || heldIds.has(row.externalId)) return;
    const match = matches[index];
    const candidateId = overlaps.get(row.line)?.id;
    if (candidateId) {
      if (fresh.has(row.externalId)) alreadyPresent++;
      changed.push({
        ...historyDetails({ ...row, externalId: row.externalId }),
        status: "matched",
        transactionId: candidateId,
      });
      newIdentities.push({
        accountId,
        transactionId: candidateId,
        fingerprint: row.fingerprint,
        externalId: row.externalId,
        origin: "pluggy",
        matchReason: "automatic",
        sourceBalanceCents: row.balanceCents === null ? null : BigInt(row.balanceCents),
      });
      return;
    }
    const invoicePayment = invoicePayments.has(row.line);
    if (needsBankReview(match, invoicePayment)) {
      review.push(reviewRow({ ...row, externalId: row.externalId }, invoicePayment));
      return;
    }

    const originalDescription = statementDescription(row);
    const defaults = matchImportRules(rules, {
      scope: "bank",
      description: row.description,
      detail: row.detail,
      kind: row.amountCents > 0 ? "RECEITA" : "DESPESA",
    });
    const description = defaults.description ?? originalDescription;
    const id = randomUUID();
    changed.push({ ...historyDetails({ ...row, externalId: row.externalId }), status: "created", transactionId: id });
    if (defaults.tagIds) ruleTags.set(id, defaults.tagIds);
    entries.push({
      id,
      userId: user.id,
      accountId,
      description,
      date: parseDay(row.date),
      amount: row.amountCents / 100,
      kind: row.amountCents > 0 ? "ENTRADA" : "SAIDA",
      categoryId: defaults.categoryId ?? match.suggestedCategoryId,
      merchantId: defaults.merchantId ?? guessMerchant(originalDescription, merchants)?.id ?? null,
      importOrigin: "pluggy",
    });
    newIdentities.push({
      accountId,
      transactionId: id,
      fingerprint: row.fingerprint,
      externalId: row.externalId,
      origin: "pluggy",
      matchReason: "created",
      sourceBalanceCents: row.balanceCents === null ? null : BigInt(row.balanceCents),
      sourceDescription: description === originalDescription ? null : originalDescription,
    });
    balanceDelta += row.amountCents;
  });

  const pending = reviewBatch(
    review.sort((left, right) => left.date.localeCompare(right.date)),
    previous,
  );
  const outstanding = reviewHistory(pending.rows);
  if (pending.blocked) return { ...pending, alreadyPresent: known.length, entries: [...known, ...outstanding] };
  const projected = Math.round(account.balance.toNumber() * 100) + balanceDelta;
  if (Math.abs(projected) > MAX_BALANCE_CENTS) throw new Error("Account balance overflow");
  if (entries.length) {
    await tx.transaction.createMany({ data: entries });
    await attachRuleTags(tx, "transaction", ruleTags);
    await incrementAccountBalances(tx, new Map([[accountId, balanceDelta / 100]]));
  }
  if (newIdentities.length) await tx.statementImportIdentity.createMany({ data: newIdentities });
  return { ...pending, added: entries.length, alreadyPresent, entries: [...known, ...changed, ...outstanding] };
}
