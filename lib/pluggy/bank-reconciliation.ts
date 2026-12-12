import { sameStatementMemo, type MatchResult, type MatchRow, type MatchTransaction } from "../statement-match";

const DAY_MS = 86_400_000;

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
) {
  const [candidate, alternative] = match.candidates;
  if (!candidate || alternative || candidateUses.get(candidate.id) !== 1 || match.split) return null;
  if (match.transferCandidates.some(({ reasons }) => reasons.some(({ code }) => code === "oppositeSameDate")))
    return null;
  return sameStatementMemo(row, candidate.description) ? candidate : null;
}

export function needsBankReview(match: MatchResult, invoicePayment: boolean) {
  return (
    invoicePayment ||
    match.ownTransfer ||
    Boolean(match.split) ||
    match.candidates.some(({ reasons }) =>
      reasons.some(({ code }) => code === "sameDateAndAmount" || code === "similarDescription"),
    ) ||
    match.transferCandidates.some(({ reasons }) =>
      reasons.some(({ code }) => code === "oppositeSameDate" || code === "similarDescription"),
    )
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
    if (!pairs.some(({ row, candidate }) => sameStatementMemo(row, candidate.description))) continue;
    const targetEntries = accountLedger.filter((entry) => entry.date === targetDay);
    if (targetEntries.length !== group.length || targetEntries.some((entry) => !amounts.has(entry.amountCents)))
      continue;
    for (const { row, candidate } of pairs) confirmed.set(row.line, candidate.id);
  }
  return confirmed;
}
