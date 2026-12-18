"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { isoDay, parseDay } from "@/lib/dates";
import { isDemoEmail } from "@/lib/demo-config";
import type { Prisma } from "@/lib/generated/prisma/client";
import { loadImportRules } from "@/lib/import-rules/data";
import { attachRuleTags } from "@/lib/import-rules/apply-tags";
import { matchImportRules } from "@/lib/import-rules/match";
import { incrementAccountBalances, transferEntries } from "@/lib/ledger-write";
import { loadMerchantCandidates } from "@/lib/merchants/data";
import { guessMerchant } from "@/lib/merchants/match";
import { pluggyEnabled } from "@/lib/pluggy/config";
import { verifyPluggyStatement } from "@/lib/pluggy/source-proof";
import {
  conflictingBankIdentity,
  isPlausibleBankMatch,
  strongBankOverlapMatches,
} from "@/lib/pluggy/bank-reconciliation";
import { loadPendingBankTransfers, type PendingBankTransferRow } from "@/lib/pluggy/pending-transfers";
import { bankReviewReason, bankTransferReviewVersion } from "@/lib/pluggy/review-center";
import { bankReviewMatches, hasInitialBankReview, possibleInvoicePayment, readReview } from "@/lib/pluggy/sync-review";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { CsvError, parseStatementCsv, type CsvErrorCode, type CsvOptions } from "@/lib/statement-csv";
import { isOfxStatement, OfxError, parseStatementOfx, type OfxErrorCode } from "@/lib/statement-ofx";
import { identifyStatementRows, type IdentifiedStatementRow } from "@/lib/statement-identity";
import {
  MAX_STATEMENT_BYTES,
  MAX_STATEMENT_ROWS,
  statementDescription,
  type ImportDecision,
  type ImportPreview,
  type ImportResult,
} from "@/lib/statement-import-types";
import { matchStatementRows, recordedStatementDescription } from "@/lib/statement-match";

const MATCH_WINDOW_DAYS = 3;
const DAY_MS = 86_400_000;
const MAX_BALANCE_CENTS = BigInt(99_999_999_999_999);

const ledgerSelection = {
  id: true,
  accountId: true,
  date: true,
  description: true,
  categoryId: true,
  amount: true,
  kind: true,
  transferGroupId: true,
  cofrinhoMovement: { select: { id: true } },
  statementImportIdentities: {
    select: { externalId: true, origin: true, sourceBalanceCents: true, sourceDescription: true },
  },
} satisfies Prisma.TransactionSelect;

type LedgerEntry = Prisma.TransactionGetPayload<{ select: typeof ledgerSelection }>;
type Result<T> = { ok: true; data: T } | { ok: false; error: string };

type ImportErrorKey =
  | `csv.${CsvErrorCode}`
  | `ofx.${OfxErrorCode}`
  | "incompleteData"
  | "invalidData"
  | "chooseAccount"
  | "chooseFile"
  | "checkMapping"
  | "readFailed"
  | "tooManyRows"
  | "chooseAtLeastOne"
  | "invalidChoice"
  | "checkSplit"
  | "checkLineChoices"
  | "checkSelectedEntries"
  | "checkRenameEntries"
  | "invalidRename"
  | "accountUnavailable"
  | "previewFailed"
  | "entryUnavailable"
  | "statementChanged"
  | "linkChanged"
  | "conflictingNames"
  | "splitSameChoice"
  | "alreadyLinked"
  | "checkTransferAccounts"
  | "counterpartInTransfer"
  | "invalidCategory"
  | "invalidMerchant"
  | "invalidAction"
  | "splitMismatch"
  | "accountsUnavailable"
  | "balanceLimit"
  | "concurrentChanges"
  | "saveFailed";

class ImportError extends Error {
  key: ImportErrorKey;
  values?: Record<string, string | number>;

  constructor(key: ImportErrorKey, values?: Record<string, string | number>) {
    super(key);
    this.key = key;
    this.values = values;
  }
}

function readJson(formData: FormData, key: string): unknown {
  const value = formData.get(key);
  if (typeof value !== "string") throw new ImportError("incompleteData");
  try {
    return JSON.parse(value);
  } catch {
    throw new ImportError("invalidData");
  }
}

async function readStatement(formData: FormData, user: { id: string; email: string }) {
  const accountId = formData.get("accountId");
  if (typeof accountId !== "string" || !accountId || accountId.length > 255) {
    throw new ImportError("chooseAccount");
  }
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0 || file.size > MAX_STATEMENT_BYTES) {
    throw new ImportError("chooseFile");
  }
  const pluggyReviewLinkId = formData.get("pluggyReviewLinkId");
  const pluggySourceProof = formData.get("pluggySourceProof");
  const isPluggy = pluggyReviewLinkId !== null || pluggySourceProof !== null;
  if (isPluggy && (!pluggyEnabled() || isDemoEmail(user.email))) throw new ImportError("statementChanged");
  const options = !isPluggy && formData.has("options") ? readJson(formData, "options") : {};
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new ImportError("checkMapping");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (
    pluggySourceProof !== null &&
    (typeof pluggySourceProof !== "string" || !verifyPluggyStatement(user.id, bytes, pluggySourceProof))
  )
    throw new ImportError("statementChanged");
  let parsed: Pick<ReturnType<typeof parseStatementCsv>, "rows" | "issues" | "closingBalanceCents">;
  try {
    parsed =
      !isPluggy && isOfxStatement(bytes) ? parseStatementOfx(bytes) : parseStatementCsv(bytes, options as CsvOptions);
  } catch (error) {
    throw new ImportError(
      error instanceof CsvError ? `csv.${error.code}` : error instanceof OfxError ? `ofx.${error.code}` : "readFailed",
    );
  }
  if (parsed.rows.length + parsed.issues.length > MAX_STATEMENT_ROWS) {
    throw new ImportError("tooManyRows");
  }
  const identified = identifyStatementRows(parsed.rows);
  if (
    pluggyReviewLinkId !== null &&
    (typeof pluggyReviewLinkId !== "string" ||
      !pluggyReviewLinkId ||
      pluggyReviewLinkId.length > 255 ||
      parsed.issues.length > 0 ||
      identified.issues.length > 0 ||
      !identified.rows.length)
  )
    throw new ImportError("statementChanged");
  return {
    accountId,
    rows: identified.rows,
    issues: [...parsed.issues, ...identified.issues].sort((a, b) => a.line - b.line),
    closingBalanceCents: parsed.closingBalanceCents,
    pluggyReviewLinkId,
    isPluggy,
  };
}

function readDecisions(formData: FormData, allowEmpty: boolean) {
  const input = readJson(formData, "decisions");
  if (!Array.isArray(input) || (!input.length && !allowEmpty) || input.length > MAX_STATEMENT_ROWS) {
    throw new ImportError("chooseAtLeastOne");
  }
  const decisions = new Map<number, ImportDecision>();
  for (const item of input) {
    if (
      !item ||
      typeof item !== "object" ||
      !Number.isInteger(item.line) ||
      item.line < 1 ||
      (item.action !== "import" && item.action !== "match" && item.action !== "split") ||
      decisions.has(item.line)
    ) {
      throw new ImportError("invalidChoice");
    }
    const decision: ImportDecision = { line: item.line, action: item.action };
    if (item.action === "split") {
      if (typeof item.divide !== "boolean") throw new ImportError("checkSplit", { line: item.line });
      decision.divide = item.divide;
    }
    for (const key of [
      "transactionId",
      "description",
      "categoryId",
      "merchantId",
      "transferAccountId",
      "counterpartTransactionId",
      "confirmPendingTransfer",
    ] as const) {
      const value: unknown = item[key];
      if (value === undefined) continue;
      if (typeof value !== "string" || value.length > (key === "description" ? 80 : 255)) {
        throw new ImportError("checkLineChoices", { line: item.line });
      }
      decision[key] = value.trim();
    }
    if (
      (decision.action !== "import") !== Boolean(decision.transactionId) ||
      (decision.action === "split" && (decision.transferAccountId || decision.categoryId || decision.merchantId)) ||
      ((decision.counterpartTransactionId || decision.confirmPendingTransfer) && !decision.transferAccountId)
    ) {
      throw new ImportError("checkSelectedEntries", { line: item.line });
    }
    decisions.set(decision.line, decision);
  }
  return decisions;
}

function readNameOptions(formData: FormData) {
  const renameMatched = formData.get("renameMatched") === "true";
  const keepPreviousName = renameMatched && formData.get("keepPreviousName") === "true";
  const recognized = new Map<number, string>();
  if (renameMatched && formData.has("recognizedNames")) {
    const input = readJson(formData, "recognizedNames");
    if (!Array.isArray(input) || input.length > MAX_STATEMENT_ROWS) {
      throw new ImportError("checkRenameEntries");
    }
    for (const item of input) {
      if (
        !item ||
        !Number.isSafeInteger(item.line) ||
        item.line < 1 ||
        recognized.has(item.line) ||
        typeof item.transactionId !== "string" ||
        !item.transactionId ||
        item.transactionId.length > 255
      ) {
        throw new ImportError("invalidRename");
      }
      recognized.set(item.line, item.transactionId);
    }
  }
  return { renameMatched, keepPreviousName, recognized };
}

function amountCents(amount: Prisma.Decimal) {
  return Math.round(amount.toNumber() * 100);
}

function loadIdentities(
  tx: Prisma.TransactionClient,
  userId: string,
  accountId: string,
  rows: IdentifiedStatementRow[],
) {
  return tx.statementImportIdentity.findMany({
    where: { accountId, transaction: { userId, accountId }, fingerprint: { in: rows.map((row) => row.fingerprint) } },
    select: {
      fingerprint: true,
      externalId: true,
      transactionId: true,
      transaction: { select: { description: true } },
    },
  });
}

async function loadPluggyReview(
  tx: Prisma.TransactionClient,
  userId: string,
  { accountId, rows, pluggyReviewLinkId }: Awaited<ReturnType<typeof readStatement>>,
) {
  if (!pluggyReviewLinkId) return null;
  const link = await tx.pluggyLink.findFirst({
    where: { id: pluggyReviewLinkId, userId, bankAccountId: accountId },
    select: { id: true, pendingReview: true },
  });
  if (!link) throw new ImportError("statementChanged");

  const pending = readReview(link.pendingReview, "bank");
  const byExternalId = new Map(pending.map((row) => [row.externalId, row]));
  if (rows.some((row) => !row.externalId || !bankReviewMatches(row, byExternalId.get(row.externalId))))
    throw new ImportError("statementChanged");
  return { link, pending };
}

async function importFailure(error: unknown, fallback: "previewFailed" | "saveFailed") {
  const t = await getTranslations("statementImport.errors");
  const key = error instanceof ImportError ? error.key : fallback;
  const values = error instanceof ImportError ? error.values : undefined;
  return { ok: false as const, error: t(key, values) };
}

export async function previewStatementImport(formData: FormData): Promise<Result<ImportPreview>> {
  const user = await requireUser();
  try {
    const statement = await readStatement(formData, user);
    const { accountId, rows, issues, closingBalanceCents } = statement;
    const pluggyReview = await loadPluggyReview(prisma, user.id, statement);
    const account = await prisma.bankAccount.findFirst({
      where: { id: accountId, userId: user.id, archivedAt: null },
      select: { balance: true },
    });
    if (!account) throw new ImportError("accountUnavailable");
    const balanceCents = amountCents(account.balance);
    if (!rows.length) return { ok: true, data: { rows: [], issues, balanceCents, closingBalanceCents } };

    const days = rows.map((row) => parseDay(row.date).getTime());
    const [identities, ledger, categories, pendingTransfers, rules] = await Promise.all([
      loadIdentities(prisma, user.id, accountId, rows),
      prisma.transaction.findMany({
        where: {
          userId: user.id,
          account: { archivedAt: null },
          date: {
            gte: new Date(Math.min(...days) - MATCH_WINDOW_DAYS * DAY_MS),
            lte: new Date(Math.max(...days) + MATCH_WINDOW_DAYS * DAY_MS),
          },
        },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }],
        select: ledgerSelection,
      }),
      prisma.category.findMany({ where: { userId: user.id }, select: { id: true, name: true, kind: true } }),
      loadPendingBankTransfers(prisma, user.id, accountId, user.name, pluggyReview?.pending ?? []),
      loadImportRules(user.id),
    ]);
    const merchantNames = new Map(rules.map(({ merchantId, merchantName }) => [merchantId, merchantName]));
    const ruleTagRefs = new Map(rules.flatMap(({ tags = [] }) => tags.map((tag) => [tag.id, tag] as const)));
    const byFingerprint = new Map(identities.map((identity) => [identity.fingerprint, identity]));
    const prepared = rows.map(({ fingerprint, ...row }) => {
      const identity = byFingerprint.get(fingerprint);
      return {
        ...row,
        existingId: identity?.transactionId ?? null,
        existingDescription: identity?.transaction.description ?? null,
        identityReason: identity ? (identity.externalId ? ("bank-id" as const) : ("fingerprint" as const)) : null,
      };
    });
    const matchingRows = prepared.map((row) => ({
      ...row,
      canLinkPriorImport: true,
    }));
    const matchingLedger = ledger.map((entry) => ({
      id: entry.id,
      description: entry.description,
      comparisonDescription: recordedStatementDescription(entry.statementImportIdentities),
      accountId: entry.accountId,
      amountCents: amountCents(entry.amount),
      date: isoDay(entry.date),
      categoryId: entry.categoryId,
      isTransfer: entry.kind === "MOVIMENTACAO" || Boolean(entry.cofrinhoMovement),
      hasStatementIdentity: entry.statementImportIdentities.length > 0,
      identities: entry.statementImportIdentities,
    }));
    const matches = matchStatementRows(matchingRows, matchingLedger, categories, accountId, user.name);
    const pendingInvoicePayments = new Set(
      pluggyReview?.pending.filter(({ invoicePayment }) => invoicePayment).map(({ externalId }) => externalId),
    );
    const invoicePayments = new Set(
      rows
        .filter(
          (row) =>
            (row.externalId !== null && pendingInvoicePayments.has(row.externalId)) ||
            possibleInvoicePayment(row.description) ||
            possibleInvoicePayment(row.detail ?? ""),
        )
        .map(({ line }) => line),
    );
    const origin = statement.isPluggy ? "pluggy" : "csv";
    const overlaps = strongBankOverlapMatches(
      matchingRows,
      matches,
      matchingLedger,
      accountId,
      origin,
      invoicePayments,
    );
    const identitiesByEntry = new Map(matchingLedger.map(({ id, identities }) => [id, identities]));
    const initialBatch = hasInitialBankReview(pluggyReview?.link.pendingReview);
    return {
      ok: true,
      data: {
        rows: prepared.map((row, index) => {
          const match = matches[index];
          const pendingTransfer = row.externalId ? pendingTransfers.get(row.externalId) : undefined;
          const overlap = overlaps.get(row.line);
          const hasExistingCounterpart =
            pendingTransfer &&
            ledger.some(
              (entry) =>
                entry.accountId === pendingTransfer.accountId &&
                amountCents(entry.amount) === pendingTransfer.amountCents &&
                Math.abs(entry.date.getTime() - parseDay(pendingTransfer.date).getTime()) <= MATCH_WINDOW_DAYS * DAY_MS,
            );
          const candidates = match.candidates
            .filter((candidate) => candidate.id === overlap?.id || isPlausibleBankMatch(candidate))
            .map((candidate) => {
              if (candidate.id === overlap?.id && (!pendingTransfer || !overlap.shiftedDay)) {
                return {
                  ...candidate,
                  confidence: Math.max(candidate.confidence, 85),
                  reasons: overlap.shiftedDay
                    ? [...candidate.reasons, { code: "shiftedDayBatch" as const }]
                    : candidate.reasons,
                };
              }
              return {
                ...candidate,
                confidence: Math.min(candidate.confidence, 84),
                reasons: conflictingBankIdentity(row, origin, identitiesByEntry.get(candidate.id) ?? [])
                  ? [...candidate.reasons, { code: "conflictingBankIdentity" as const }]
                  : candidate.reasons,
              };
            });
          const transferCandidates = match.transferCandidates.map((candidate) =>
            pendingTransfer?.accountId === candidate.accountId &&
            conflictingBankIdentity(
              { externalId: pendingTransfer.externalId, balanceCents: null },
              "pluggy",
              identitiesByEntry.get(candidate.id) ?? [],
            )
              ? { ...candidate, reasons: [...candidate.reasons, { code: "conflictingBankIdentity" as const }] }
              : candidate,
          );
          const rule = row.existingId
            ? {}
            : matchImportRules(rules, {
                scope: "bank",
                description: row.description,
                detail: row.detail,
                kind: row.amountCents > 0 ? "RECEITA" : "DESPESA",
              });
          const merchantName = rule.merchantId ? merchantNames.get(rule.merchantId) : undefined;
          const ruleTags = (rule.tagIds ?? []).flatMap((id) => ruleTagRefs.get(id) ?? []);
          const ruleSuggestion =
            rule.description || rule.categoryId || merchantName || ruleTags.length
              ? {
                  description: rule.description,
                  categoryId: rule.categoryId,
                  merchant: rule.merchantId && merchantName ? { id: rule.merchantId, name: merchantName } : undefined,
                  tags: ruleTags.length ? ruleTags : undefined,
                }
              : undefined;
          return {
            ...row,
            ...match,
            candidates,
            transferCandidates,
            ruleSuggestion,
            pluggyReviewReason:
              statement.isPluggy && !row.existingId
                ? bankReviewReason(match, invoicePayments.has(row.line), initialBatch)
                : undefined,
            ...(pendingTransfer && !hasExistingCounterpart
              ? {
                  pendingTransferAccountId: pendingTransfer.accountId,
                  pendingTransferExternalId: pendingTransfer.externalId,
                }
              : {}),
          };
        }),
        balanceCents,
        closingBalanceCents,
        issues,
      },
    };
  } catch (error) {
    return importFailure(error, "previewFailed");
  }
}

function validateLedgerEntry(
  row: IdentifiedStatementRow,
  entry: LedgerEntry | undefined,
  accountId: string,
  expectedCents: number,
  used: Set<string>,
) {
  if (
    !entry ||
    entry.accountId !== accountId ||
    amountCents(entry.amount) !== expectedCents ||
    Math.abs(entry.date.getTime() - parseDay(row.date).getTime()) > MATCH_WINDOW_DAYS * DAY_MS ||
    used.has(entry.id)
  ) {
    throw new ImportError("entryUnavailable", { line: row.line });
  }
  used.add(entry.id);
  return entry;
}

function transactionErrorCode(error: unknown) {
  return error && typeof error === "object" && "code" in error ? error.code : undefined;
}

function findExistingTransferLeg(
  tx: Prisma.TransactionClient,
  userId: string,
  accountId: string,
  row: Pick<IdentifiedStatementRow, "date" | "amountCents">,
) {
  const day = parseDay(row.date).getTime();
  return tx.transaction.findFirst({
    where: {
      userId,
      accountId,
      amount: row.amountCents / 100,
      date: {
        gte: new Date(day - MATCH_WINDOW_DAYS * DAY_MS),
        lte: new Date(day + MATCH_WINDOW_DAYS * DAY_MS),
      },
    },
    select: { id: true },
  });
}

async function saveStatement(
  { id: userId, name: ownerName }: { id: string; name: string },
  statement: Awaited<ReturnType<typeof readStatement>>,
  decisions: Map<number, ImportDecision>,
  nameOptions: ReturnType<typeof readNameOptions>,
  transferVersion?: string,
) {
  const { rows, accountId } = statement;
  const origin = statement.isPluggy ? "pluggy" : "csv";
  const previousNameLabel = (await getTranslations("statementImport.notes"))("previousName");
  const lineNumbers = new Set(rows.map((row) => row.line));
  if ([...decisions.keys(), ...nameOptions.recognized.keys()].some((line) => !lineNumbers.has(line))) {
    throw new ImportError("statementChanged");
  }
  const selections = [...decisions.values()];
  const accountIds = new Set([accountId]);
  const entryIds = new Set<string>();
  const categoryIds = new Set<string>();
  const merchantIds = new Set<string>();
  for (const { transferAccountId, transactionId, counterpartTransactionId, categoryId, merchantId } of selections) {
    if (transferAccountId) accountIds.add(transferAccountId);
    if (transactionId) entryIds.add(transactionId);
    if (counterpartTransactionId) entryIds.add(counterpartTransactionId);
    if (categoryId) categoryIds.add(categoryId);
    if (merchantId) merchantIds.add(merchantId);
  }

  return prisma.$transaction(
    async (tx) => {
      const [accounts, ledger, categories, previous, pluggyReview, rules, selectedMerchants] = await Promise.all([
        tx.bankAccount.findMany({
          where: { id: { in: [...accountIds] }, userId, archivedAt: null },
          select: { id: true, name: true, balance: true },
        }),
        tx.transaction.findMany({
          where: { id: { in: [...entryIds] }, userId },
          select: ledgerSelection,
        }),
        tx.category.findMany({
          where: { id: { in: [...categoryIds] }, userId },
          select: { id: true, kind: true },
        }),
        loadIdentities(tx, userId, accountId, rows),
        loadPluggyReview(tx, userId, statement),
        loadImportRules(userId, tx),
        merchantIds.size
          ? tx.merchant.findMany({
              where: { id: { in: [...merchantIds] }, OR: [{ userId }, { userId: null }] },
              select: { id: true },
            })
          : [],
      ]);
      const accountById = new Map(accounts.map((item) => [item.id, item]));
      const ledgerById = new Map(ledger.map((item) => [item.id, item]));
      const categoryById = new Map(categories.map((item) => [item.id, item]));
      const allowedMerchants = new Set(selectedMerchants.map(({ id }) => id));
      const saved = new Map(previous.map((item) => [item.fingerprint, item]));
      const account = accountById.get(accountId);
      if (!account) throw new ImportError("accountUnavailable");
      const pendingTransfers: Map<string, PendingBankTransferRow> = selections.some(
        ({ transferAccountId }) => transferAccountId,
      )
        ? await loadPendingBankTransfers(tx, userId, accountId, ownerName, pluggyReview?.pending ?? [])
        : new Map();
      const resolvedCounterparts = new Map<string, Set<string>>();

      const used = new Set(previous.map((item) => item.transactionId));
      const balanceChanges = new Map<string, bigint>();
      const newEntries: Prisma.TransactionCreateManyInput[] = [];
      const ruleTags = new Map<string, string[]>();
      const originalNames = new Map<string, { source: string; forMerchantGuess: boolean }>();
      const identities: Prisma.StatementImportIdentityCreateManyInput[] = [];
      const conversions = new Map<string, string>();
      const splits = new Map<string, { rows: IdentifiedStatementRow[]; divide: boolean }>();
      const amountUpdates = new Map<string, number>();
      let imported = 0;
      let matched = 0;
      let divided = 0;

      const names = new Map<string, string>();
      function queueName(id: string, row: IdentifiedStatementRow) {
        const next = statementDescription(row);
        if (names.has(id) && names.get(id) !== next) {
          throw new ImportError("conflictingNames", { line: row.line });
        }
        names.set(id, next);
      }

      function addEntry(entry: Prisma.TransactionCreateManyInput, cents: number) {
        const id = randomUUID();
        balanceChanges.set(entry.accountId, (balanceChanges.get(entry.accountId) ?? BigInt(0)) + BigInt(cents));
        newEntries.push({ ...entry, id, importOrigin: origin });
        return id;
      }

      function linkIdentity(
        row: IdentifiedStatementRow,
        transactionId: string,
        matchReason: "created" | "manual" | "transfer" | "split",
        destination = accountId,
        sourceDescription?: string,
      ) {
        identities.push({
          accountId: destination,
          transactionId,
          fingerprint: row.fingerprint,
          externalId: row.externalId,
          origin,
          matchReason,
          sourceBalanceCents: row.balanceCents === null ? null : BigInt(row.balanceCents),
          sourceDescription,
        });
      }

      for (const row of rows) {
        const decision = decisions.get(row.line);
        const existing = saved.get(row.fingerprint);
        const recognizedId = nameOptions.recognized.get(row.line);
        if (recognizedId && recognizedId !== existing?.transactionId) {
          throw new ImportError("linkChanged", { line: row.line });
        }
        if (existing) {
          if (transferVersion) throw new ImportError("statementChanged");
          if (nameOptions.renameMatched && (recognizedId || decision?.transactionId === existing.transactionId)) {
            queueName(existing.transactionId, row);
          }
          continue;
        }
        if (!decision) continue;
        if (decision.action === "split") {
          const group = splits.get(decision.transactionId!) ?? { rows: [], divide: Boolean(decision.divide) };
          if (group.divide !== Boolean(decision.divide)) {
            throw new ImportError("splitSameChoice", { line: row.line });
          }
          group.rows.push(row);
          splits.set(decision.transactionId!, group);
          continue;
        }
        const picked = decision.transactionId
          ? validateLedgerEntry(row, ledgerById.get(decision.transactionId), accountId, row.amountCents, used)
          : null;
        if (picked && conflictingBankIdentity(row, origin, picked.statementImportIdentities)) {
          throw new ImportError("alreadyLinked", { line: row.line });
        }
        const sourceDescription = statementDescription(row);
        let description = decision.description || sourceDescription;
        const date = parseDay(row.date);
        let transactionId = picked?.id;
        if (decision.transferAccountId) {
          const counterAccount = accountById.get(decision.transferAccountId);
          if (
            !counterAccount ||
            counterAccount.id === accountId ||
            (picked && picked.kind === "MOVIMENTACAO") ||
            picked?.cofrinhoMovement ||
            picked?.transferGroupId
          ) {
            throw new ImportError("checkTransferAccounts", { line: row.line });
          }
          const paired = row.externalId ? pendingTransfers.get(row.externalId) : undefined;
          const pendingCounterpart = paired?.accountId === counterAccount.id ? paired : undefined;
          if (decision.confirmPendingTransfer && pendingCounterpart?.externalId !== decision.confirmPendingTransfer) {
            throw new ImportError("statementChanged");
          }
          if (transferVersion) {
            const source = pluggyReview?.pending.find(({ externalId }) => externalId === row.externalId);
            if (
              !source ||
              !pluggyReview ||
              !pendingCounterpart ||
              bankTransferReviewVersion({ ...source, accountId, linkId: pluggyReview.link.id }, pendingCounterpart) !==
                transferVersion
            ) {
              throw new ImportError("statementChanged");
            }
          }
          const counterpart = decision.counterpartTransactionId
            ? validateLedgerEntry(
                row,
                ledgerById.get(decision.counterpartTransactionId),
                counterAccount.id,
                -row.amountCents,
                used,
              )
            : null;
          if (pendingCounterpart && !counterpart && !decision.confirmPendingTransfer) {
            throw new ImportError("statementChanged");
          }
          if (
            counterpart &&
            (counterpart.kind === "MOVIMENTACAO" || counterpart.transferGroupId || counterpart.cofrinhoMovement)
          ) {
            throw new ImportError("counterpartInTransfer", { line: row.line });
          }
          let counterpartIdentity: IdentifiedStatementRow | undefined;
          if (pendingCounterpart) {
            if (transferVersion && !picked && (await findExistingTransferLeg(tx, userId, accountId, row))) {
              throw new ImportError("entryUnavailable", { line: row.line });
            }
            if (
              counterpart &&
              conflictingBankIdentity(
                { externalId: pendingCounterpart.externalId, balanceCents: null },
                "pluggy",
                counterpart.statementImportIdentities,
              )
            )
              throw new ImportError("alreadyLinked", { line: row.line });
            const resolved = resolvedCounterparts.get(pendingCounterpart.linkId);
            if (resolved?.has(pendingCounterpart.externalId)) throw new ImportError("statementChanged");
            if (!counterpart && (await findExistingTransferLeg(tx, userId, counterAccount.id, pendingCounterpart))) {
              throw new ImportError("entryUnavailable", { line: row.line });
            }
            counterpartIdentity = identifyStatementRows([
              { ...pendingCounterpart, line: row.line, balanceCents: null, category: null },
            ]).rows[0];
            if (!counterpartIdentity) throw new ImportError("statementChanged");
            if (resolved) resolved.add(pendingCounterpart.externalId);
            else resolvedCounterparts.set(pendingCounterpart.linkId, new Set([pendingCounterpart.externalId]));
          }
          const credit = row.amountCents > 0;
          const entries = transferEntries(
            userId,
            credit ? counterAccount : account,
            credit ? account : counterAccount,
            date,
            Math.abs(row.amountCents) / 100,
            description,
          );
          const primary = credit ? entries.incoming : entries.outgoing;
          const other = credit ? entries.outgoing : entries.incoming;
          if (picked) conversions.set(picked.id, primary.transferGroupId);
          else transactionId = addEntry(primary, row.amountCents);
          if (counterpart) conversions.set(counterpart.id, other.transferGroupId);
          const counterpartId = counterpart?.id ?? addEntry(other, -row.amountCents);
          if (counterpartIdentity) {
            linkIdentity(counterpartIdentity, counterpartId, "transfer", counterAccount.id);
          }
        } else if (!picked) {
          const kind = row.amountCents > 0 ? "ENTRADA" : "SAIDA";
          const categoryKind = kind === "ENTRADA" ? "RECEITA" : "DESPESA";
          const rule = matchImportRules(rules, {
            scope: "bank",
            description: row.description,
            detail: row.detail,
            kind: categoryKind,
          });
          const category = decision.categoryId ? categoryById.get(decision.categoryId) : null;
          if (decision.categoryId && (!category || category.kind !== categoryKind)) {
            throw new ImportError("invalidCategory", { line: row.line });
          }
          if (decision.merchantId && !allowedMerchants.has(decision.merchantId)) {
            throw new ImportError("invalidMerchant", { line: row.line });
          }
          if (decision.description === undefined) description = rule.description ?? sourceDescription;
          transactionId = addEntry(
            {
              userId,
              accountId,
              date,
              description,
              kind,
              amount: row.amountCents / 100,
              categoryId: decision.categoryId === undefined ? rule.categoryId : category?.id,
              merchantId: decision.merchantId === undefined ? rule.merchantId : decision.merchantId || null,
            },
            row.amountCents,
          );
          if (rule.tagIds) ruleTags.set(transactionId, rule.tagIds);
          if (description !== sourceDescription) {
            originalNames.set(transactionId, {
              source: sourceDescription,
              forMerchantGuess: description === rule.description,
            });
          }
        }

        if (!transactionId) throw new ImportError("invalidAction", { line: row.line });
        linkIdentity(
          row,
          transactionId,
          decision.transferAccountId ? "transfer" : picked ? "manual" : "created",
          accountId,
          originalNames.get(transactionId)?.source,
        );
        if (picked) {
          matched++;
          if (nameOptions.renameMatched) queueName(picked.id, row);
        } else imported++;
      }

      for (const [id, { rows: parts, divide }] of splits) {
        const entry = ledgerById.get(id);
        const [first, ...others] = parts;
        if (
          !entry ||
          parts.length < 2 ||
          entry.accountId !== accountId ||
          used.has(id) ||
          entry.kind === "MOVIMENTACAO" ||
          entry.transferGroupId ||
          entry.cofrinhoMovement ||
          entry.statementImportIdentities.length ||
          parts.reduce((sum, part) => sum + part.amountCents, 0) !== amountCents(entry.amount) ||
          parts.some(
            (part) => Math.abs(entry.date.getTime() - parseDay(part.date).getTime()) > MATCH_WINDOW_DAYS * DAY_MS,
          )
        ) {
          throw new ImportError("splitMismatch", { lines: parts.map((part) => part.line).join(", ") });
        }
        used.add(id);
        matched += parts.length;
        if (!divide) {
          for (const part of parts) linkIdentity(part, id, "split");
          continue;
        }
        divided++;
        amountUpdates.set(id, first.amountCents / 100);
        linkIdentity(first, id, "split");
        for (const part of others) {
          const partId = randomUUID();
          newEntries.push({
            id: partId,
            userId,
            accountId,
            date: parseDay(part.date),
            description: entry.description,
            kind: entry.kind,
            amount: part.amountCents / 100,
            categoryId: entry.categoryId,
            importOrigin: origin,
          });
          linkIdentity(part, partId, "split");
        }
      }

      const increments = new Map<string, number>();
      let balanceCents = amountCents(account.balance);
      for (const [id, delta] of balanceChanges) {
        const affectedAccount = accountById.get(id);
        if (!affectedAccount) throw new ImportError("accountsUnavailable");
        const projected = BigInt(amountCents(affectedAccount.balance)) + delta;
        if (projected > MAX_BALANCE_CENTS || projected < -MAX_BALANCE_CENTS) {
          throw new ImportError("balanceLimit");
        }
        if (id === accountId) balanceCents = Number(projected);
        increments.set(id, Number(delta) / 100);
      }

      if (newEntries.length) {
        const candidates = await loadMerchantCandidates(userId);
        for (const entry of newEntries) {
          if (entry.kind === "MOVIMENTACAO" || entry.merchantId !== undefined) continue;
          const original = entry.id ? originalNames.get(entry.id) : undefined;
          const source = original?.forMerchantGuess ? original.source : entry.description;
          entry.merchantId = guessMerchant(source, candidates)?.id ?? null;
        }
        await tx.transaction.createMany({ data: newEntries });
        await attachRuleTags(tx, "transaction", ruleTags);
      }
      for (const [id, amount] of [...amountUpdates].sort(([left], [right]) => left.localeCompare(right))) {
        await tx.transaction.update({ where: { id, userId }, data: { amount } });
      }
      for (const [id, transferGroupId] of [...conversions].sort(([left], [right]) => left.localeCompare(right))) {
        await tx.transaction.update({
          where: { id, userId },
          data: { kind: "MOVIMENTACAO", transferGroupId, categoryId: null },
        });
      }
      let renamed = 0;
      if (names.size) {
        const replacements = [...names].map(([id, description]) => ({ id, description }));
        renamed = await tx.$executeRaw`
          UPDATE "transaction" AS t
          SET description = replacement.description,
              notes = CASE
                WHEN ${nameOptions.keepPreviousName}::boolean
                  AND strpos(chr(10) || coalesce(t.notes, '') || chr(10), chr(10) || ${previousNameLabel}::text || ' ' || t.description || chr(10)) = 0
                THEN concat_ws(chr(10), nullif(t.notes, ''), ${previousNameLabel}::text || ' ' || t.description)
                ELSE t.notes
              END,
              "updatedAt" = CURRENT_TIMESTAMP
          FROM jsonb_to_recordset(${JSON.stringify(replacements)}::jsonb) AS replacement(id text, description text)
          WHERE t.id = replacement.id AND t."userId" = ${userId}
            AND t."accountId" = ${accountId} AND t.description <> replacement.description
        `;
      }
      if (identities.length) await tx.statementImportIdentity.createMany({ data: identities });
      await incrementAccountBalances(tx, increments);
      for (const [id, resolved] of resolvedCounterparts) {
        const counterpartLink = await tx.pluggyLink.findFirst({
          where: { id, userId },
          select: { pendingReview: true },
        });
        if (!counterpartLink) throw new ImportError("statementChanged");
        const pending = readReview(counterpartLink.pendingReview, "bank");
        const remaining = pending.filter(({ externalId }) => !resolved.has(externalId));
        if (pending.length - remaining.length !== resolved.size) throw new ImportError("statementChanged");
        await tx.pluggyLink.update({
          where: { id },
          data: {
            pendingReview: {
              kind: "bank",
              rows: remaining.map((row) => ({ ...row })),
              ...(remaining.length && hasInitialBankReview(counterpartLink.pendingReview) ? { initial: true } : {}),
            },
          },
        });
      }
      if (pluggyReview) {
        const resolved = new Set(rows.flatMap(({ externalId }) => (externalId ? [externalId] : [])));
        const remaining = pluggyReview.pending.filter(({ externalId }) => !resolved.has(externalId));
        const ignored = rows.flatMap(({ line, externalId, fingerprint }) =>
          externalId && !decisions.has(line) && !saved.has(fingerprint)
            ? [{ bankAccountId: accountId, externalId }]
            : [],
        );
        if (ignored.length) await tx.pluggyBankIgnored.createMany({ data: ignored, skipDuplicates: true });
        await tx.pluggyLink.update({
          where: { id: pluggyReview.link.id },
          data: {
            pendingReview: {
              kind: "bank",
              rows: remaining.map((row) => ({ ...row })),
              ...(remaining.length && hasInitialBankReview(pluggyReview.link.pendingReview) ? { initial: true } : {}),
            },
          },
        });
      }
      return {
        imported,
        matched,
        divided,
        alreadyImported: saved.size,
        renamed,
        balanceCents,
      };
    },
    { isolationLevel: "Serializable", timeout: 15_000 },
  );
}

export async function commitStatementImport(formData: FormData): Promise<Result<ImportResult>> {
  const user = await requireUser();
  try {
    const statement = await readStatement(formData, user);
    const nameOptions = readNameOptions(formData);
    const decisions = readDecisions(formData, Boolean(statement.pluggyReviewLinkId) || nameOptions.recognized.size > 0);
    const transferVersion = formData.get("pluggyTransferVersion");
    if (transferVersion !== null) {
      const [decision] = decisions.values();
      if (
        typeof transferVersion !== "string" ||
        !/^[\w-]{43}$/.test(transferVersion) ||
        !statement.pluggyReviewLinkId ||
        statement.rows.length !== 1 ||
        decisions.size !== 1 ||
        decision.action !== "import" ||
        !decision.confirmPendingTransfer ||
        decision.counterpartTransactionId
      )
        throw new ImportError("statementChanged");
    }
    for (let attempt = 0; ; attempt++) {
      let result: ImportResult;
      try {
        result = await saveStatement(user, statement, decisions, nameOptions, transferVersion ?? undefined);
      } catch (error) {
        const code = transactionErrorCode(error);
        if (code !== "P2034" && code !== "P2002") throw error;
        if (attempt === 2) throw new ImportError("concurrentChanges");
        continue;
      }
      revalidatePath("/", "layout");
      return { ok: true, data: result };
    }
  } catch (error) {
    return importFailure(error, "saveFailed");
  }
}
