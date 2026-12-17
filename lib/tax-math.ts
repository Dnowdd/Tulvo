export type DeductibleRole = "health" | "education";
export type IncomeKind = "salary" | "yield" | "other";

export interface DatedAmount {
  date: Date;
  amount: number;
}

export interface DeductibleMapping {
  health: string[];
  education: string[];
}

export const round2 = (value: number) => Math.round(value * 100) / 100;

export function yearStart(year: number) {
  return new Date(Date.UTC(year, 0, 1));
}

export function yearCutoff(year: number) {
  return new Date(Date.UTC(year + 1, 0, 1));
}

export function inYear(date: Date, year: number) {
  const time = date.getTime();
  return time >= yearStart(year).getTime() && time < yearCutoff(year).getTime();
}

export function availableTaxYears(earliest: Date | null, today: Date) {
  const current = today.getUTCFullYear();
  const first = Math.min(earliest ? earliest.getUTCFullYear() : current - 1, current - 1);
  const years: number[] = [];
  for (let year = current; year >= first; year--) years.push(year);
  return years;
}

export function parseTaxYear(value: string | undefined, years: number[], today: Date) {
  const fallback = today.getUTCFullYear() - 1;
  const year = Number(value);
  return Number.isInteger(year) && years.includes(year) ? year : fallback;
}

export function balanceAt(current: number, movements: DatedAmount[], cutoff: Date) {
  const later = movements
    .filter((movement) => movement.date.getTime() >= cutoff.getTime())
    .reduce((sum, movement) => sum + Math.round(movement.amount * 100), 0);
  return (Math.round(current * 100) - later) / 100;
}

export function cofrinhoDelta(kind: string, amount: number) {
  return kind === "RESGATAR" ? -amount : amount;
}

export function valueAt(valuations: DatedAmount[], cutoff: Date) {
  let found: DatedAmount | null = null;
  for (const valuation of valuations) {
    if (valuation.date.getTime() >= cutoff.getTime()) continue;
    if (!found || valuation.date.getTime() > found.date.getTime()) found = valuation;
  }
  return found ? round2(found.amount) : null;
}

export function openAt(createdAt: Date, settledAt: Date | null, cutoff: Date) {
  return createdAt.getTime() < cutoff.getTime() && (settledAt == null || settledAt.getTime() >= cutoff.getTime());
}

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const SALARY = /\b(salario|salary|payroll|folha|proventos|ferias|decimo terceiro|adiantamento salarial|plr)\b/;
const YIELD = /\b(rendimento|rendimentos|juros|interest|dividendo|dividendos|dividend|yield|jcp)\b/;

export function classifyIncome(description: string, categoryName: string | null): IncomeKind {
  const text = fold(`${categoryName ?? ""} ${description}`);
  if (SALARY.test(text)) return "salary";
  if (YIELD.test(text)) return "yield";
  return "other";
}

export function payeeKey(merchantId: string | null, description: string) {
  return merchantId ? `m:${merchantId}` : `d:${fold(description)}`;
}

export interface IncomeEntry {
  description: string;
  amount: number;
  merchantId: string | null;
  merchantName: string | null;
  categoryName: string | null;
}

export interface IncomeGroup {
  key: string;
  payer: string;
  category: string | null;
  kind: IncomeKind;
  total: number;
  count: number;
}

export function groupIncome(entries: IncomeEntry[]): IncomeGroup[] {
  const groups = new Map<string, IncomeGroup>();
  for (const entry of entries) {
    const payer = entry.merchantName ?? entry.description.trim();
    const key = `${payeeKey(entry.merchantId, entry.description)}|${entry.categoryName ?? ""}`;
    const group = groups.get(key) ?? {
      key,
      payer,
      category: entry.categoryName,
      kind: classifyIncome(entry.description, entry.categoryName),
      total: 0,
      count: 0,
    };
    group.total = round2(group.total + entry.amount);
    group.count += 1;
    groups.set(key, group);
  }
  const order: Record<IncomeKind, number> = { salary: 0, other: 1, yield: 2 };
  return [...groups.values()]
    .filter((group) => group.total > 0)
    .sort((a, b) => order[a.kind] - order[b.kind] || b.total - a.total);
}

const HEALTH = /\b(saude|health|medic\w*|odonto\w*|dent\w*|hospita\w*|clinica\w*|psicolog\w*|terapia|therapy)\b/;
const EDUCATION =
  /\b(educacao|education|escola|school|faculdade|universidade|college|university|tuition|mensalidade escolar)\b/;

export function defaultDeductibleMapping(categories: { id: string; name: string }[]): DeductibleMapping {
  const health: string[] = [];
  const education: string[] = [];
  for (const category of categories) {
    const name = fold(category.name);
    if (HEALTH.test(name)) health.push(category.id);
    else if (EDUCATION.test(name)) education.push(category.id);
  }
  return { health, education };
}

export function resolveDeductibleMapping(
  saved: DeductibleMapping | null,
  categories: { id: string; name: string }[],
): DeductibleMapping {
  if (!saved) return defaultDeductibleMapping(categories);
  const known = new Set(categories.map((category) => category.id));
  const health = [...new Set(saved.health)].filter((id) => known.has(id));
  const education = [...new Set(saved.education)].filter((id) => known.has(id) && !health.includes(id));
  return { health, education };
}

export function roleOf(mapping: DeductibleMapping, categoryId: string | null): DeductibleRole | null {
  if (!categoryId) return null;
  if (mapping.health.includes(categoryId)) return "health";
  if (mapping.education.includes(categoryId)) return "education";
  return null;
}

export interface ExpenseEntry {
  description: string;
  spent: number;
  categoryId: string | null;
  merchantId: string | null;
  merchantName: string | null;
}

export interface PayeeGroup {
  id: string;
  key: string;
  payee: string;
  role: DeductibleRole;
  total: number;
  count: number;
  taxId: string | null;
}

export function groupDeductible(
  entries: ExpenseEntry[],
  mapping: DeductibleMapping,
  taxIds: Record<string, string>,
): PayeeGroup[] {
  const groups = new Map<string, PayeeGroup>();
  for (const entry of entries) {
    const role = roleOf(mapping, entry.categoryId);
    if (!role) continue;
    const payee = payeeKey(entry.merchantId, entry.description);
    const key = `${role}|${payee}`;
    const group = groups.get(key) ?? {
      id: key,
      key: payee,
      payee: entry.merchantName ?? entry.description.trim(),
      role,
      total: 0,
      count: 0,
      taxId: taxIds[payee] ?? null,
    };
    group.total = round2(group.total + entry.spent);
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()].filter((group) => group.total > 0).sort((a, b) => b.total - a.total);
}

export function taxIdDigits(value: string) {
  return value.replace(/\D/g, "");
}

function checkDigit(digits: number[], weights: number[]) {
  const sum = digits.reduce((total, digit, index) => total + digit * weights[index], 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

export function isValidCpf(value: string) {
  const digits = taxIdDigits(value);
  if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
  const numbers = [...digits].map(Number);
  const first = checkDigit(numbers.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = checkDigit(numbers.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return first === numbers[9] && second === numbers[10];
}

export function isValidCnpj(value: string) {
  const digits = taxIdDigits(value);
  if (!/^\d{14}$/.test(digits) || /^(\d)\1{13}$/.test(digits)) return false;
  const numbers = [...digits].map(Number);
  const first = checkDigit(numbers.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = checkDigit(numbers.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return first === numbers[12] && second === numbers[13];
}

export function formatTaxId(value: string) {
  const digits = taxIdDigits(value);
  if (digits.length === 11) return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (digits.length === 14) return digits.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return value;
}

export function normalizeTaxId(value: string) {
  const digits = taxIdDigits(value);
  if (!digits) return "";
  if (isValidCpf(digits) || isValidCnpj(digits)) return digits;
  return null;
}

export function sumNullable(values: (number | null)[]) {
  return round2(values.reduce<number>((sum, value) => sum + (value ?? 0), 0));
}
