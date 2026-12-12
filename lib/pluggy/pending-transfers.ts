import type { Prisma } from "@/lib/generated/prisma/client";
import { createStatementOwnerMatcher } from "@/lib/statement-match";
import { readReview, type BankReviewRow } from "./sync-review";

export interface PendingBankTransferRow extends BankReviewRow {
  accountId: string;
  linkId: string;
}

function transferKey(date: string, amountCents: number) {
  return `${date}:${amountCents}`;
}

export function findPendingBankTransfers(
  accountId: string,
  rows: PendingBankTransferRow[],
  ownerName: string,
): Map<string, PendingBankTransferRow> {
  const isOwner = createStatementOwnerMatcher(ownerName);
  const byDateAndAmount = new Map<string, PendingBankTransferRow[]>();
  for (const row of rows) {
    const key = transferKey(row.date, row.amountCents);
    const group = byDateAndAmount.get(key) ?? [];
    group.push(row);
    byDateAndAmount.set(key, group);
  }

  const matches = new Map<string, PendingBankTransferRow>();
  for (const row of rows) {
    if (row.accountId !== accountId || !isOwner(row)) continue;
    const sameSign = byDateAndAmount.get(transferKey(row.date, row.amountCents));
    const oppositeSign = byDateAndAmount.get(transferKey(row.date, -row.amountCents));
    if (sameSign?.length !== 1 || oppositeSign?.length !== 1) continue;
    const [counterpart] = oppositeSign;
    if (counterpart.accountId !== row.accountId && isOwner(counterpart)) {
      matches.set(row.externalId, counterpart);
    }
  }
  return matches;
}

export async function loadPendingBankTransfers(
  tx: Prisma.TransactionClient,
  userId: string,
  accountId: string,
  ownerName: string,
  pending: BankReviewRow[],
) {
  if (!pending.length) return new Map<string, PendingBankTransferRow>();
  const targets = new Set(
    pending.flatMap((row) => [transferKey(row.date, row.amountCents), transferKey(row.date, -row.amountCents)]),
  );
  const links = await tx.pluggyLink.findMany({
    where: { userId, bankAccount: { is: { userId, archivedAt: null } } },
    select: { id: true, bankAccountId: true, pendingReview: true },
  });
  const rows = links.flatMap(({ id, bankAccountId, pendingReview }) =>
    bankAccountId
      ? readReview(pendingReview, "bank")
          .filter((row) => targets.has(transferKey(row.date, row.amountCents)))
          .map((row) => ({ ...row, accountId: bankAccountId, linkId: id }))
      : [],
  );
  const matches = findPendingBankTransfers(accountId, rows, ownerName);
  if (!matches.size) return matches;

  const address = (accountId: string, externalId: string) => JSON.stringify([accountId, externalId]);
  const candidates = new Set(
    [...matches].flatMap(([id, counterpart]) => [
      address(accountId, id),
      address(counterpart.accountId, counterpart.externalId),
    ]),
  );
  const accounts = new Map<string, string[]>();
  for (const row of rows) {
    if (!candidates.has(address(row.accountId, row.externalId))) continue;
    const ids = accounts.get(row.accountId) ?? [];
    ids.push(row.externalId);
    accounts.set(row.accountId, ids);
  }
  const identities = await tx.statementImportIdentity.findMany({
    where: {
      OR: [...accounts].map(([accountId, ids]) => ({ accountId, externalId: { in: ids } })),
      transaction: { userId },
    },
    select: { accountId: true, externalId: true },
  });
  const linked = new Set(
    identities.flatMap(({ accountId, externalId }) => (externalId ? [address(accountId, externalId)] : [])),
  );
  for (const [id, counterpart] of matches) {
    if (linked.has(address(accountId, id)) || linked.has(address(counterpart.accountId, counterpart.externalId))) {
      matches.delete(id);
    }
  }
  return matches;
}
