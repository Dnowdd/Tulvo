import { normalizeText } from "../merchants/match";

export type PluggyDestination = { id: string; name: string; detail?: string; balance?: number };

const GENERIC_WORDS = new Set([
  "account",
  "banco",
  "bank",
  "checking",
  "conta",
  "corrente",
  "digital",
  "joint",
  "pagamento",
  "poupanca",
  "principal",
  "savings",
]);

function nameWords(value: string) {
  return normalizeText(value)
    .split(" ")
    .filter((word) => word.length >= 3 && /[a-z]/.test(word) && !GENERIC_WORDS.has(word));
}

function nameScore(source: string[], destination: string[]) {
  if (!source.length || !destination.length) return 0;
  if (source.join("") === destination.join("")) return 3;
  if (source.every((word) => destination.includes(word)) || destination.every((word) => source.includes(word)))
    return 2;
  return source.filter((word) => destination.includes(word)).length >= 2 ? 1 : 0;
}

function balancesAreClose(source: number, destination?: number) {
  if (destination === undefined || !Number.isFinite(source) || !Number.isFinite(destination)) return false;
  if (Math.min(Math.abs(source), Math.abs(destination)) < 50 || Math.sign(source) !== Math.sign(destination))
    return false;
  const tolerance = Math.max(2, Math.min(50, Math.abs(source) * 0.01));
  return Math.abs(source - destination) <= tolerance;
}

export function suggestPluggyDestination(source: { name: string; balance: number }, destinations: PluggyDestination[]) {
  const sourceWords = nameWords(source.name);
  const ranked = destinations
    .map((destination) => {
      const name = Math.max(
        nameScore(sourceWords, nameWords(destination.name)),
        nameScore(sourceWords, nameWords(destination.detail ?? "")),
      );
      const closeBalance = balancesAreClose(source.balance, destination.balance);
      return { destination, nameMatch: name > 0, closeBalance, score: name * 2 + Number(closeBalance) };
    })
    .sort((left, right) => right.score - left.score);

  const [best, next] = ranked;
  if (!best?.score || best.score === next?.score) return null;
  return best;
}
