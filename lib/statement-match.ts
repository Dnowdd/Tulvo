import type { ImportCandidate, ImportReason, ImportSplit } from "@/lib/statement-import-types";

export interface MatchRow {
  line: number;
  date: string;
  description: string;
  detail: string | null;
  amountCents: number;
  category: string | null;
  existingId: string | null;
  canLinkPriorImport?: boolean;
}

export interface MatchTransaction {
  id: string;
  accountId: string;
  date: string;
  description: string;
  comparisonDescription?: string;
  amountCents: number;
  categoryId: string | null;
  isTransfer: boolean;
  hasStatementIdentity: boolean;
}

export function recordedStatementDescription(identities: { sourceDescription?: string | null }[]) {
  return identities.find(({ sourceDescription }) => sourceDescription)?.sourceDescription ?? undefined;
}

export interface MatchCategory {
  id: string;
  name: string;
  kind: "RECEITA" | "DESPESA";
}

export interface MatchResult {
  candidates: ImportCandidate[];
  transferCandidates: ImportCandidate[];
  suggestedCategoryId: string | null;
  possibleTransfer: boolean;
  split: ImportSplit | null;
  ownTransfer: boolean;
}

const MAX_SPLIT_PARTS = 3;
const MAX_SPLIT_POOL = 24;

const DAY_MS = 86_400_000;
const MATCH_WINDOW = 3;
const RECOMMENDATION_MIN = 85;
const RECOMMENDATION_MARGIN = 10;
const MAX_CANDIDATES = 12;

const COMMON_MEMO_WORDS = new Set([
  "a",
  "ao",
  "as",
  "com",
  "da",
  "das",
  "de",
  "do",
  "dos",
  "e",
  "em",
  "na",
  "no",
  "o",
  "para",
  "por",
  "card",
  "cartao",
  "credito",
  "debit",
  "debito",
  "doc",
  "enviada",
  "enviado",
  "entrada",
  "ltda",
  "pagamento",
  "payment",
  "pix",
  "recebida",
  "recebido",
  "received",
  "saida",
  "sent",
  "ted",
  "transf",
  "transfer",
  "transferencia",
  "transferred",
]);

const CATEGORY_RULES = [
  {
    names: ["alimentacao", "food", "groceries", "dining"],
    memo: /\b(ifood|restaurante|lanchonete|padaria|supermercado|cafeteria|delivery|restaurant|bakery|grocery)\b/,
  },
  {
    names: ["transporte", "transport", "transportation"],
    memo: /\b(uber|99 ?app|posto de combustivel|estacionamento|pedagio|metro|parking|fuel)\b/,
  },
  { names: ["moradia", "housing", "home"], memo: /\b(aluguel|condominio|energia eletrica|rent|electricity)\b/ },
  {
    names: ["saude", "health", "healthcare"],
    memo: /\b(farmacia|drogaria|hospital|clinica|pharmacy|dentista|dentist)\b/,
  },
  { names: ["lazer", "entertainment", "leisure"], memo: /\b(netflix|spotify|cinema|theater|theatre)\b/ },
  {
    names: ["investimento", "investimentos", "investment", "investments"],
    memo: /\b(tesouro direto|cdb|rdb|fundo de investimento|investment fund)\b/,
  },
  { names: ["receita", "income", "salario", "salary"], memo: /\b(salario|folha de pagamento|salary|payroll)\b/ },
];

interface Memo {
  normalized: string;
  phrase: string;
  words: string[];
}

type PreparedRow = MatchRow & { day: number; memos: Memo[] };
type PreparedTransaction = MatchTransaction & { day: number; memo: Memo; position: number };
type TransactionBuckets = Map<number, Map<number, PreparedTransaction[]>>;

interface RankedCandidate {
  candidate: ImportCandidate;
  score: number;
}

interface TransactionRank {
  first: { row: number; score: number };
  secondScore: number;
}

function normalizeMemo(text: string) {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{Mark}/gu, "")
    .replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, " ")
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim();
}

function memo(text: string): Memo {
  const normalized = normalizeMemo(text);
  const words = [...new Set(normalized.split(" ").filter((word) => word.length > 1 && !COMMON_MEMO_WORDS.has(word)))];
  return { normalized, phrase: words.join(" "), words };
}

export function sameStatementMemo(row: Pick<MatchRow, "description" | "detail">, description: string) {
  const target = memo(description).phrase;
  return Boolean(
    target &&
    [row.description, row.detail, [row.description, row.detail].filter(Boolean).join(" ")].some(
      (text) => text && memo(text).phrase === target,
    ),
  );
}

function memoScore(row: PreparedRow, transaction: PreparedTransaction) {
  const target = transaction.memo;
  let score = 0;
  if (target.words.length === 0) return score;

  for (const source of row.memos) {
    if (source.phrase === target.phrase) return 24;
    const shared = source.words.filter((word) => target.words.includes(word)).length;
    const shorter = Math.min(source.words.length, target.words.length);
    const longer = Math.max(source.words.length, target.words.length);
    if (shared > 0 && shared === shorter && longer <= shorter + 2) score = Math.max(score, 19);
    else if (shared >= 2 && shared / longer >= 0.5) score = Math.max(score, 12);
  }
  return score;
}

function dayNumber(date: string) {
  return Date.parse(date) / DAY_MS;
}

function indexTransactions(transactions: PreparedTransaction[]) {
  const buckets: TransactionBuckets = new Map();
  for (const transaction of transactions) {
    const byDay = buckets.get(transaction.amountCents) ?? new Map<number, PreparedTransaction[]>();
    const day = byDay.get(transaction.day) ?? [];
    day.push(transaction);
    byDay.set(transaction.day, day);
    buckets.set(transaction.amountCents, byDay);
  }
  return buckets;
}

function* nearbyTransactions(buckets: TransactionBuckets, amount: number, day: number) {
  const byDay = buckets.get(amount);
  if (!byDay) return;
  for (let offset = -MATCH_WINDOW; offset <= MATCH_WINDOW; offset++) {
    yield* byDay.get(day + offset) ?? [];
  }
}

function statementDirections(rows: PreparedRow[]) {
  let increases = false;
  let decreases = false;
  for (let i = 1; i < rows.length; i++) {
    increases ||= rows[i].day > rows[i - 1].day;
    decreases ||= rows[i].day < rows[i - 1].day;
  }
  if (increases && decreases) return [];
  if (increases) return [-1];
  if (decreases) return [1];
  return [1, -1];
}

function sequenceLength(
  rows: PreparedRow[],
  rowIndex: number,
  ledger: PreparedTransaction[],
  transaction: PreparedTransaction,
  directions: number[],
) {
  const row = rows[rowIndex];
  if (Math.abs(row.day - transaction.day) > 1) return 0;
  let longest = 0;

  for (const direction of directions) {
    let length = 1;
    let distinct = false;
    for (const side of [-1, 1]) {
      for (let offset = side; Math.abs(offset) < 5; offset += side) {
        const statementNeighbor = rows[rowIndex + offset * direction];
        const ledgerNeighbor = ledger[transaction.position + offset];
        if (!statementNeighbor || !ledgerNeighbor) break;
        if (
          statementNeighbor.existingId
            ? statementNeighbor.existingId !== ledgerNeighbor.id
            : ledgerNeighbor.hasStatementIdentity && !statementNeighbor.canLinkPriorImport
        )
          break;
        if (
          statementNeighbor.amountCents !== ledgerNeighbor.amountCents ||
          Math.abs(statementNeighbor.day - ledgerNeighbor.day) > 1
        )
          break;
        length++;
        distinct ||=
          statementNeighbor.amountCents !== row.amountCents ||
          (statementNeighbor.day !== row.day && ledgerNeighbor.day !== transaction.day);
      }
    }
    if (distinct) longest = Math.max(longest, Math.min(length, 5));
  }
  return longest;
}

function displayCandidate(
  transaction: PreparedTransaction,
  confidence: number,
  reasons: ImportReason[],
): ImportCandidate {
  return {
    id: transaction.id,
    accountId: transaction.accountId,
    date: transaction.date,
    description: transaction.description,
    ...(transaction.comparisonDescription ? { comparisonDescription: transaction.comparisonDescription } : {}),
    confidence,
    reasons,
    categoryId: transaction.categoryId,
    isTransfer: transaction.isTransfer,
  };
}

function rankCandidate(transaction: PreparedTransaction, row: PreparedRow, sequence: number): RankedCandidate {
  const distance = Math.abs(row.day - transaction.day);
  const evidence = memoScore(row, transaction);
  const reasons: ImportReason[] = [
    distance === 0 ? { code: "sameDateAndAmount" } : { code: "sameAmountDaysApart", days: distance },
  ];
  if (evidence > 0) reasons.push({ code: "similarDescription" });
  if (transaction.hasStatementIdentity) reasons.push({ code: "linkedElsewhere" });
  if (sequence >= 3) reasons.push({ code: "consecutive", count: sequence });
  const sequenceBonus = sequence >= 5 ? 25 : sequence >= 3 ? 18 : 0;
  const score = [70, 62, 55, 48][distance] + evidence + sequenceBonus;
  return { candidate: displayCandidate(transaction, Math.min(score, 99), reasons), score };
}

function compareCandidates(left: RankedCandidate, right: RankedCandidate) {
  return (
    right.score - left.score ||
    right.candidate.date.localeCompare(left.candidate.date) ||
    left.candidate.id.localeCompare(right.candidate.id)
  );
}

function keepCandidate(candidates: RankedCandidate[], ranked: RankedCandidate) {
  const last = candidates[candidates.length - 1];
  if (candidates.length === MAX_CANDIDATES && compareCandidates(ranked, last) >= 0) return;
  const position = candidates.findIndex((candidate) => compareCandidates(ranked, candidate) < 0);
  if (position === -1) candidates.push(ranked);
  else candidates.splice(position, 0, ranked);
  if (candidates.length > MAX_CANDIDATES) candidates.pop();
}

function recordRank(ranks: Map<string, TransactionRank>, id: string, row: number, score: number) {
  const rank = ranks.get(id);
  if (!rank) ranks.set(id, { first: { row, score }, secondScore: 0 });
  else if (score > rank.first.score) ranks.set(id, { first: { row, score }, secondScore: rank.first.score });
  else rank.secondScore = Math.max(rank.secondScore, score);
}

function findSplit(
  pool: PreparedRow[],
  target: number,
  size: number,
  start = 0,
  picked: PreparedRow[] = [],
): PreparedRow[] | null {
  if (picked.length === size) {
    return picked.reduce((sum, row) => sum + row.amountCents, 0) === target ? picked : null;
  }
  for (let i = start; i < pool.length; i++) {
    const found: PreparedRow[] | null = findSplit(pool, target, size, i + 1, [...picked, pool[i]]);
    if (found) return found;
  }
  return null;
}

function splitSuggestions(rows: PreparedRow[], ledger: PreparedTransaction[], blocked: Set<string>) {
  const suggestions = new Map<number, ImportSplit>();
  for (const transaction of ledger) {
    if (transaction.isTransfer || transaction.hasStatementIdentity || blocked.has(transaction.id)) continue;
    const byDay = new Map<number, PreparedRow[]>();
    for (const row of rows) {
      if (
        suggestions.has(row.line) ||
        Math.sign(row.amountCents) !== Math.sign(transaction.amountCents) ||
        Math.abs(row.amountCents) >= Math.abs(transaction.amountCents) ||
        Math.abs(row.day - transaction.day) > 1
      )
        continue;
      byDay.set(row.day, [...(byDay.get(row.day) ?? []), row]);
    }
    let parts: PreparedRow[] | null = null;
    for (const pool of byDay.values()) {
      const limited = pool.slice(0, MAX_SPLIT_POOL);
      for (let size = 2; size <= MAX_SPLIT_PARTS && !parts; size++) {
        parts = findSplit(limited, transaction.amountCents, size);
      }
      if (parts) break;
    }
    if (!parts) continue;
    const split: ImportSplit = {
      transactionId: transaction.id,
      description: transaction.description,
      date: transaction.date,
      amountCents: transaction.amountCents,
      lines: parts.map((row) => row.line).sort((a, b) => a - b),
    };
    for (const row of parts) suggestions.set(row.line, split);
  }
  return suggestions;
}

function historyFor(transactions: MatchTransaction[]) {
  const phrases = new Map<string, Map<string, number>>();
  for (const transaction of transactions) {
    if (!transaction.categoryId || transaction.isTransfer) continue;
    const { phrase } = memo(transaction.comparisonDescription ?? transaction.description);
    if (!phrase) continue;
    const votes = phrases.get(phrase) ?? new Map<string, number>();
    votes.set(transaction.categoryId, (votes.get(transaction.categoryId) ?? 0) + 1);
    phrases.set(phrase, votes);
  }
  return phrases;
}

function suggestCategory(
  row: PreparedRow,
  categories: MatchCategory[],
  history: ReturnType<typeof historyFor>,
  linkedCategoryId: string | null,
) {
  const kind = row.amountCents > 0 ? "RECEITA" : "DESPESA";
  const valid = categories.filter((category) => category.kind === kind);
  const explicit = row.category ? normalizeMemo(row.category) : null;
  const explicitCategories = valid.filter((category) => normalizeMemo(category.name) === explicit);
  if (explicitCategories.length === 1) return explicitCategories[0].id;
  if (linkedCategoryId && valid.some((category) => category.id === linkedCategoryId)) return linkedCategoryId;

  const votes = new Map<string, number>();
  for (const phrase of new Set(row.memos.map((entry) => entry.phrase))) {
    for (const [categoryId, count] of history.get(phrase) ?? []) {
      if (valid.some((category) => category.id === categoryId))
        votes.set(categoryId, (votes.get(categoryId) ?? 0) + count);
    }
  }
  const [first, second] = [...votes].sort((left, right) => right[1] - left[1]);
  if (first && (!second || first[1] > second[1])) return first[0];
  if (first) return null;

  for (const rule of CATEGORY_RULES) {
    if (!row.memos.some((entry) => rule.memo.test(entry.normalized))) continue;
    const matchingCategories = valid.filter((item) => rule.names.includes(normalizeMemo(item.name)));
    if (matchingCategories.length === 1) return matchingCategories[0].id;
  }
  return null;
}

function transferOptions(row: PreparedRow, buckets: TransactionBuckets) {
  const options: RankedCandidate[] = [];
  for (const transaction of nearbyTransactions(buckets, -row.amountCents, row.day)) {
    const distance = Math.abs(row.day - transaction.day);
    const evidence = memoScore(row, transaction);
    const score = [74, 62, 54, 47][distance] + evidence;
    const reasons: ImportReason[] = [
      distance === 0 ? { code: "oppositeSameDate" } : { code: "oppositeDaysApart", days: distance },
    ];
    if (evidence > 0) reasons.push({ code: "similarDescription" });
    keepCandidate(options, { candidate: displayCandidate(transaction, Math.min(score, 84), reasons), score });
  }
  return options;
}

function ownerPattern(ownerName: string | undefined) {
  const words = normalizeMemo(ownerName ?? "")
    .split(" ")
    .filter((word) => word.length > 1 && !COMMON_MEMO_WORDS.has(word));
  if (words.length < 2) return null;
  const first = words[0];
  const last = words[words.length - 1];
  return (memos: Memo[]) =>
    memos.some(({ normalized }) => {
      const tokens = normalized.split(" ");
      return tokens.includes(first) && tokens.includes(last);
    });
}

export function createStatementOwnerMatcher(ownerName: string) {
  const isOwner = ownerPattern(ownerName);
  return ({ description, detail }: Pick<MatchRow, "description" | "detail">) =>
    Boolean(isOwner?.(detail ? [memo(description), memo(detail)] : [memo(description)]));
}

export function matchStatementRows(
  rows: MatchRow[],
  transactions: MatchTransaction[],
  categories: MatchCategory[],
  selectedAccountId: string,
  ownerName?: string,
): MatchResult[] {
  const isOwner = ownerPattern(ownerName);
  const preparedRows = rows.map((row) => ({
    ...row,
    day: dayNumber(row.date),
    memos: row.detail ? [memo(row.description), memo(row.detail)] : [memo(row.description)],
  }));
  const prepare = (transaction: MatchTransaction, position: number): PreparedTransaction => ({
    ...transaction,
    day: dayNumber(transaction.date),
    memo: memo(transaction.comparisonDescription ?? transaction.description),
    position,
  });
  const ledger = transactions.filter((transaction) => transaction.accountId === selectedAccountId).map(prepare);
  const reservedIds = new Set(rows.flatMap((row) => (row.existingId ? [row.existingId] : [])));
  const sameAccount = indexTransactions(ledger.filter((transaction) => !reservedIds.has(transaction.id)));
  const otherAccounts = indexTransactions(
    transactions
      .filter((transaction) => transaction.accountId !== selectedAccountId && !transaction.isTransfer)
      .map(prepare),
  );
  const directions = statementDirections(preparedRows);
  const history = historyFor(transactions);
  const ranks = new Map<string, TransactionRank>();

  const candidatesByRow = preparedRows.map((row, rowIndex) => {
    const candidates: RankedCandidate[] = [];
    if (row.existingId) return candidates;
    const nearbyRows = preparedRows.slice(Math.max(0, rowIndex - 4), rowIndex + 5);
    const distinctContext = nearbyRows.some(
      (neighbor) => neighbor.amountCents !== row.amountCents || neighbor.day !== row.day,
    );
    for (const transaction of nearbyTransactions(sameAccount, row.amountCents, row.day)) {
      if (transaction.hasStatementIdentity && !row.canLinkPriorImport) continue;
      const length = distinctContext ? sequenceLength(preparedRows, rowIndex, ledger, transaction, directions) : 0;
      const ranked = rankCandidate(transaction, row, length);
      recordRank(ranks, transaction.id, rowIndex, ranked.score);
      keepCandidate(candidates, ranked);
    }
    return candidates;
  });

  const blocked = new Set(reservedIds);
  for (const candidates of candidatesByRow) for (const { candidate } of candidates) blocked.add(candidate.id);
  const splits = splitSuggestions(
    preparedRows.filter((row, index) => !row.existingId && candidatesByRow[index].length === 0),
    ledger,
    blocked,
  );

  return preparedRows.map((row, index) => {
    const raw = candidatesByRow[index];
    const best = raw[0];
    const rank = best ? ranks.get(best.candidate.id) : undefined;
    const onlyExact =
      best &&
      rank &&
      raw.length === 1 &&
      best.candidate.date === row.date &&
      rank.first.row === index &&
      rank.secondScore === 0;
    const recommended =
      onlyExact ||
      (best &&
        rank &&
        best.score >= RECOMMENDATION_MIN &&
        best.score - (raw[1]?.score ?? 0) >= RECOMMENDATION_MARGIN &&
        rank.first.row === index &&
        best.score - rank.secondScore >= RECOMMENDATION_MARGIN);
    const candidates = raw.map(({ candidate, score }, position) => {
      if (onlyExact && position === 0 && score < RECOMMENDATION_MIN) {
        return {
          ...candidate,
          confidence: RECOMMENDATION_MIN + 5,
          reasons: [...candidate.reasons, { code: "onlyEntryForDateAmount" as const }],
        };
      }
      if (recommended && position === 0) return candidate;
      return {
        ...candidate,
        confidence: Math.min(score, RECOMMENDATION_MIN - 1),
        reasons:
          score >= RECOMMENDATION_MIN
            ? [...candidate.reasons, { code: "anotherPossibleMatch" as const }]
            : candidate.reasons,
      };
    });

    const transfers = row.existingId ? [] : transferOptions(row, otherAccounts);
    return {
      candidates,
      transferCandidates: transfers.map((option) => option.candidate),
      suggestedCategoryId: suggestCategory(row, categories, history, recommended ? best.candidate.categoryId : null),
      possibleTransfer:
        transfers.some((option) => option.score >= 85) ||
        row.memos.some(({ normalized }) => /\b(pix|ted|doc|transf|transferencia|transfer)\b/.test(normalized)),
      split: splits.get(row.line) ?? null,
      ownTransfer: !row.existingId && Boolean(isOwner?.(row.memos)),
    };
  });
}
