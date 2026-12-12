import "server-only";

import { randomUUID } from "node:crypto";
import { isoDay, parseDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { incrementAccountBalances } from "@/lib/ledger-write";
import { guessMerchant, type MerchantCandidate } from "@/lib/merchants/match";
import { parseStatementCsv } from "@/lib/statement-csv";
import { identifyStatementRows } from "@/lib/statement-identity";
import { MAX_STATEMENT_BYTES, MAX_STATEMENT_ROWS, statementDescription } from "@/lib/statement-import-types";
import { matchStatementRows } from "@/lib/statement-match";
import { pluggyAmountInBrl, pluggyStatementCsv, type PluggyTransaction } from "./statement";
import { bankCandidateUses, needsBankReview, safeBankMatch, shiftedBankDayMatches } from "./bank-reconciliation";
import { bankReviewCsv, mergeReview, possibleInvoicePayment, readReview, type BankReviewRow } from "./sync-review";

const DAY = 86_400_000;
const MAX_BALANCE_CENTS = 99_999_999_999_999;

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

function reviewRow({ externalId, date, description, detail, amountCents }: BankReviewRow): BankReviewRow {
  return { externalId, date, description, detail, amountCents };
}

function reviewBatch(rows: BankReviewRow[], previous: BankReviewRow[]) {
  const blocked = rows.length > MAX_STATEMENT_ROWS || Buffer.byteLength(bankReviewCsv(rows)) > MAX_STATEMENT_BYTES;
  if (blocked && !previous.length) throw new Error("Pluggy review exceeds size limit");
  return { added: 0, rows: blocked ? previous : rows, blocked };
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
    stageOnly?: boolean;
  },
) {
  const { accountId, user, rows: fetched, previousReview, transactions, merchants, stageOnly } = input;
  const previous = readReview(previousReview, "bank");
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
  const combined = mergeReview(previous, fetched, new Set());
  if (stageOnly) {
    const pending = combined.filter(({ externalId }) => !alreadyHandled.has(externalId)).map(reviewRow);
    return reviewBatch(pending, previous);
  }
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
  if (!rows.length) return { added: 0, rows: [], blocked: false };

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
        statementImportIdentities: { select: { externalId: true } },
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
    categoryId: entry.categoryId,
    amountCents: Math.round(entry.amount.toNumber() * 100),
    isTransfer: entry.kind === "MOVIMENTACAO" || Boolean(entry.cofrinhoMovement),
    hasStatementIdentity: Boolean(entry.statementImportIdentities.length),
  }));
  const matches = matchStatementRows(matchingRows, matchingLedger, categories, accountId, user.name);
  const byExternalId = new Map(transactions.map((transaction) => [transaction.id, transaction]));
  const candidateUses = bankCandidateUses(matches);
  const shifted = shiftedBankDayMatches(matchingRows, matches, matchingLedger, accountId, candidateUses);
  const alreadyHasProviderIdentity = new Set(
    ledger
      .filter((entry) => entry.statementImportIdentities.some(({ externalId }) => externalId !== null))
      .map(({ id }) => id),
  );
  const review: BankReviewRow[] = [];
  const entries: Prisma.TransactionCreateManyInput[] = [];
  const newIdentities: Prisma.StatementImportIdentityCreateManyInput[] = [];
  let balanceDelta = 0;

  rows.forEach((row, index) => {
    if (!row.externalId || alreadyHandled.has(row.externalId)) return;
    const match = matches[index];
    const candidateId = safeBankMatch(row, match, candidateUses)?.id ?? shifted.get(row.line);
    if (candidateId && !alreadyHasProviderIdentity.has(candidateId)) {
      newIdentities.push({
        accountId,
        transactionId: candidateId,
        fingerprint: row.fingerprint,
        externalId: row.externalId,
      });
      return;
    }
    const operation = byExternalId.get(row.externalId)?.operationType;
    const invoicePayment =
      possibleInvoicePayment(row.description, operation) || possibleInvoicePayment(row.detail ?? "");
    if (needsBankReview(match, invoicePayment)) {
      review.push(reviewRow({ ...row, externalId: row.externalId }));
      return;
    }

    const description = statementDescription(row);
    const id = randomUUID();
    entries.push({
      id,
      userId: user.id,
      accountId,
      description,
      date: parseDay(row.date),
      amount: row.amountCents / 100,
      kind: row.amountCents > 0 ? "ENTRADA" : "SAIDA",
      categoryId: match.suggestedCategoryId,
      merchantId: guessMerchant(description, merchants)?.id ?? null,
    });
    newIdentities.push({ accountId, transactionId: id, fingerprint: row.fingerprint, externalId: row.externalId });
    balanceDelta += row.amountCents;
  });

  const pending = reviewBatch(review, previous);
  if (pending.blocked) return pending;
  const projected = Math.round(account.balance.toNumber() * 100) + balanceDelta;
  if (Math.abs(projected) > MAX_BALANCE_CENTS) throw new Error("Account balance overflow");
  if (entries.length) {
    await tx.transaction.createMany({ data: entries });
    await incrementAccountBalances(tx, new Map([[accountId, balanceDelta / 100]]));
  }
  if (newIdentities.length) await tx.statementImportIdentity.createMany({ data: newIdentities });
  return { ...pending, added: entries.length };
}
