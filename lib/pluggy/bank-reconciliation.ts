import { sameStatementMemo, type MatchResult, type MatchRow, type MatchTransaction } from "../statement-match";
import type { ImportCandidate } from "../statement-import-types";
import { possibleInvoicePayment } from "./sync-review";

const DAY_MS = 86_400_000;

export type BankStatementOrigin = "csv" | "pluggy";

export interface BankStatementIdentity {
  externalId: string | null;
  origin: string | null;
  sourceBalanceCents: bigint | null;
}

type BankIdentityInput = { externalId: string | null; balanceCents: number | null };

export function conflictingBankIdentity(
  row: BankIdentityInput,
  origin: BankStatementOrigin,
  identities: BankStatementIdentity[],
) {
  return identities.some(
    (identity) =>
      (row.externalId !== null && identity.externalId !== null && identity.externalId !== row.externalId) ||
      (identity.origin === origin &&
        row.balanceCents !== null &&
        identity.sourceBalanceCents != null &&
        identity.sourceBalanceCents !== BigInt(row.balanceCents)),
  );
}

export function bankCandidateUses(matches: MatchResult[]) {
  const counts = new Map<string, number>();
  for (const { candidates } of matches) {
    for (const { id } of candidates) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export function safeBankMatch(
  row: Pick<MatchRow, "description" | "detail">,
  match: MatchResult,
  candidateUses: ReadonlyMap<string, number>,
  invoicePayment = false,
) {
  const [candidate, alternative] = match.candidates;
  if (!candidate || alternative || candidateUses.get(candidate.id) !== 1 || match.split) return null;
  if (match.transferCandidates.some(({ reasons }) => reasons.some(({ code }) => code === "oppositeSameDate")))
    return null;
  const description = candidate.comparisonDescription ?? candidate.description;
  if (sameStatementMemo(row, description)) return candidate;
  return invoicePayment && possibleInvoicePayment(description) && isCloseBankDate(candidate) ? candidate : null;
}

function isCloseBankDate({ reasons }: ImportCandidate) {
  return reasons.some(
    (reason) => reason.code === "sameDateAndAmount" || (reason.code === "sameAmountDaysApart" && reason.days === 1),
  );
}

export function isPlausibleBankMatch(candidate: ImportCandidate) {
  return isCloseBankDate(candidate) || candidate.reasons.some(({ code }) => code === "similarDescription");
}

export function isPlausibleTransferMatch({ reasons }: ImportCandidate) {
  return reasons.some(({ code }) => code === "oppositeSameDate" || code === "similarDescription");
}

export function needsBankReview(match: MatchResult, invoicePayment: boolean) {
  return (
    invoicePayment ||
    match.ownTransfer ||
    Boolean(match.split) ||
    match.candidates.some(isPlausibleBankMatch) ||
    match.transferCandidates.some(isPlausibleTransferMatch)
  );
}

export function shiftedBankDayMatches(
  rows: MatchRow[],
  matches: MatchResult[],
  ledger: MatchTransaction[],
  accountId: string,
  candidateUses: ReadonlyMap<string, number>,
) {
  const accountLedger = ledger.filter((entry) => entry.accountId === accountId);
  const byDate = new Map<string, { row: MatchRow; match: MatchResult }[]>();
  rows.forEach((row, index) => {
    const group = byDate.get(row.date) ?? [];
    group.push({ row, match: matches[index] });
    byDate.set(row.date, group);
  });
  const confirmed = new Map<number, string>();
  for (const [day, group] of byDate) {
    const amounts = new Set(group.map(({ row }) => row.amountCents));
    if (group.length < 3 || amounts.size !== group.length || accountLedger.some((entry) => entry.date === day))
      continue;
    if (!group.some(({ row }) => row.amountCents > 0) || !group.some(({ row }) => row.amountCents < 0)) continue;

    const pairs = group.flatMap(({ row, match }) => {
      const [candidate, alternative] = match.candidates;
      if (
        row.existingId ||
        !candidate ||
        alternative ||
        candidateUses.get(candidate.id) !== 1 ||
        match.split ||
        match.transferCandidates.some(({ date }) => date === day)
      )
        return [];
      return [{ row, candidate }];
    });
    if (pairs.length !== group.length) continue;
    const targetDay = pairs[0].candidate.date;
    if (Math.abs(Date.parse(day) - Date.parse(targetDay)) !== DAY_MS) continue;
    if (pairs.some(({ candidate }) => candidate.date !== targetDay)) continue;
    if (
      !pairs.some(({ row, candidate }) =>
        sameStatementMemo(row, candidate.comparisonDescription ?? candidate.description),
      )
    )
      continue;
    const targetEntries = accountLedger.filter((entry) => entry.date === targetDay);
    if (targetEntries.length !== group.length || targetEntries.some((entry) => !amounts.has(entry.amountCents)))
      continue;
    for (const { row, candidate } of pairs) confirmed.set(row.line, candidate.id);
  }
  return confirmed;
}

export function strongBankOverlapMatches(
  rows: (MatchRow & BankIdentityInput)[],
  matches: MatchResult[],
  ledger: (MatchTransaction & { identities: BankStatementIdentity[] })[],
  accountId: string,
  origin: BankStatementOrigin,
  invoicePayments: ReadonlySet<number>,
) {
  const candidateUses = bankCandidateUses(matches);
  const shifted = shiftedBankDayMatches(rows, matches, ledger, accountId, candidateUses);
  const identitiesByEntry = new Map(ledger.map(({ id, identities }) => [id, identities]));
  const overlaps = new Map<number, { id: string; shiftedDay: boolean }>();
  rows.forEach((row, index) => {
    const match = matches[index];
    const exact = safeBankMatch(row, match, candidateUses, invoicePayments.has(row.line));
    const candidate = exact ?? (shifted.has(row.line) ? match.candidates[0] : undefined);
    if (!candidate) return;
    const identities = identitiesByEntry.get(candidate.id) ?? [];
    if (
      identities.some((identity) => identity.origin == null || identity.origin === origin) ||
      conflictingBankIdentity(row, origin, identities)
    )
      return;
    if (!exact && match.ownTransfer && !candidate.isTransfer) return;
    overlaps.set(row.line, { id: candidate.id, shiftedDay: !exact });
  });
  return overlaps;
}
