export interface MerchantCandidate {
  id: string;
  name: string;
  aliases: string[];
}

export interface MerchantGuess {
  id: string;
  score: number;
}

export function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " e ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function compactText(value: string) {
  return normalizeText(value).replace(/ /g, "");
}

export function phoneticKey(value: string) {
  let s = compactText(value);
  if (!s) return s;
  s = s
    .replace(/^h/, "")
    .replace(/ph/g, "f")
    .replace(/[sc]h/g, "x")
    .replace(/lh/g, "li")
    .replace(/nh/g, "ni")
    .replace(/qu/g, "k")
    .replace(/ck/g, "k")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/[cq]/g, "k")
    .replace(/g(?=[ei])/g, "j")
    .replace(/y/g, "i")
    .replace(/w/g, "u")
    .replace(/z/g, "s")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/(.)\1+/g, "$1")
    .replace(/^[ei]s(?=[^aeiou])/, "s")
    .replace(/^ex(?=[^aeiou])/, "x")
    .replace(/e$/, "i")
    .replace(/o$/, "u");
  return s;
}

export function editDistance(a: string, b: string, limit = Infinity) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => {
    const row = new Array<number>(cols).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j < cols; j++) d[0][j] = j;
  for (let i = 1; i < rows; i++) {
    let best = Infinity;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2][j - 2] + 1);
      d[i][j] = v;
      if (v < best) best = v;
    }
    if (best > limit) return limit + 1;
  }
  return d[a.length][b.length];
}

interface Window {
  text: string;
  key: string;
  single: boolean;
}

function windows(tokens: string[]) {
  const out: Window[] = [];
  for (let size = 1; size <= 3; size++) {
    for (let i = 0; i + size <= tokens.length; i++) {
      const parts = tokens.slice(i, i + size);
      if (size > 1 && parts.some((p) => p.length < 2)) continue;
      const text = parts.join("");
      out.push({ text, key: text.length >= 4 ? phoneticKey(text) : text, single: size === 1 });
    }
  }
  return out;
}

const pluralOnly = (a: string, b: string) => a + "s" === b || b + "s" === a;

function termScore(term: string, words: Window[], whole: string) {
  if (term.length < 2) return 0;
  let best = term.length >= 7 && whole.includes(term) ? 0.88 : 0;
  const termKey = term.length >= 5 ? phoneticKey(term) : "";
  const maxEdits = term.length >= 10 ? 2 : 1;
  for (const { text: word, key, single } of words) {
    if (word === term) return 1;
    if (term.length < 4) continue;
    if (single && word.startsWith(term) && word.length - term.length <= 4) best = Math.max(best, 0.92);
    if (term.length < 5 || word.length < 4) continue;
    if (key === termKey) {
      best = Math.max(best, 0.9);
      continue;
    }
    if (term.length < 7 || word.length < 5 || pluralOnly(word, term)) continue;
    const edits = editDistance(word, term, maxEdits);
    if (edits <= maxEdits) best = Math.max(best, 0.86 - edits * 0.02);
  }
  return best;
}

export function guessMerchant(description: string, candidates: MerchantCandidate[], threshold = 0.8) {
  const tokens = normalizeText(description).split(" ").filter(Boolean);
  if (tokens.length === 0) return null;
  const words = windows(tokens);
  const whole = tokens.join("");
  let winner: (MerchantGuess & { length: number }) | null = null;
  for (const candidate of candidates) {
    const terms = candidate.aliases.length > 0 ? candidate.aliases : [candidate.name];
    for (const raw of terms) {
      const term = compactText(raw);
      const score = termScore(term, words, whole);
      if (score < threshold) continue;
      if (!winner || score > winner.score || (score === winner.score && term.length > winner.length)) {
        winner = { id: candidate.id, score, length: term.length };
      }
    }
  }
  return winner ? { id: winner.id, score: winner.score } : null;
}

export function searchMerchantRank(query: string, candidate: MerchantCandidate) {
  const q = compactText(query);
  if (!q) return 1;
  const name = compactText(candidate.name);
  if (name === q) return 1;
  if (name.startsWith(q)) return 0.95;
  const terms = [candidate.name, ...candidate.aliases].map(compactText);
  if (terms.some((t) => t.startsWith(q))) return 0.9;
  if (terms.some((t) => t.includes(q))) return 0.8;
  if (q.length >= 3) {
    const key = phoneticKey(q);
    for (const t of terms) {
      const tk = phoneticKey(t);
      if (key.length >= 3 && tk.startsWith(key)) return 0.75;
      const head = t.slice(0, q.length + 1);
      if (editDistance(q, head, 2) <= (q.length >= 6 ? 2 : 1)) return 0.7;
      if (key.length >= 4 && editDistance(key, tk.slice(0, key.length + 1), 1) <= 1) return 0.65;
    }
  }
  return 0;
}
