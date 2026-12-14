export interface PluggyParty {
  name?: string | null;
}

export interface PluggyTransaction {
  id: string;
  providerId?: string | null;
  description: string;
  amount: number;
  amountInAccountCurrency?: number | null;
  currencyCode?: string | null;
  date: string;
  balance?: number | null;
  type: "DEBIT" | "CREDIT";
  status?: string | null;
  operationType?: string | null;
  creditCardMetadata?: {
    paymentType?: string | null;
    installmentNumber?: number | null;
    totalInstallments?: number | null;
    feeType?: string | null;
    otherCreditsType?: string | null;
  } | null;
  paymentData?: { payer?: PluggyParty | null; receiver?: PluggyParty | null } | null;
}

interface Line {
  id: string;
  day: string;
  description: string;
  detail: string;
  cents: number;
  balance: number | null;
}

const saoPaulo = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function pluggyToday(now = new Date()) {
  return saoPaulo.format(now);
}

export function pluggyDay(iso: string) {
  if (/^\d{4}-\d{2}-\d{2}(T00:00:00(\.0+)?Z)?$/.test(iso)) return iso.slice(0, 10);
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return pluggyToday(date);
}

function cents(value: number) {
  return Math.round(value * 100);
}

export function pluggyAmountInBrl(transaction: PluggyTransaction) {
  const converted = transaction.amountInAccountCurrency;
  if (converted != null) return Number.isFinite(converted) ? converted : null;
  if (transaction.currencyCode && transaction.currencyCode !== "BRL") return null;
  return Number.isFinite(transaction.amount) ? transaction.amount : null;
}

function toLine(transaction: PluggyTransaction): Line | null {
  const day = pluggyDay(transaction.date);
  const value = pluggyAmountInBrl(transaction);
  if (!day || value === null || transaction.status === "PENDING") return null;
  const magnitude = Math.abs(cents(value));
  const party = transaction.type === "DEBIT" ? transaction.paymentData?.receiver : transaction.paymentData?.payer;
  return {
    id: transaction.id,
    day,
    description: transaction.description.trim() || "Lançamento",
    detail: party?.name?.trim() ?? "",
    cents: transaction.type === "DEBIT" ? -magnitude : magnitude,
    balance: transaction.balance == null || !Number.isFinite(transaction.balance) ? null : cents(transaction.balance),
  };
}

function chainDay(group: Line[]) {
  if (group.length < 2 || group.some((line) => line.balance == null)) return group;
  const before = (line: Line) => line.balance! - line.cents;
  const start = group.filter((line) => !group.some((other) => other !== line && other.balance === before(line)));
  if (start.length !== 1) return group;
  const ordered = [start[0]];
  const left = new Set(group.filter((line) => line !== start[0]));
  while (left.size) {
    const current = ordered[ordered.length - 1];
    const next = [...left].find((line) => before(line) === current.balance);
    if (!next) return group;
    ordered.push(next);
    left.delete(next);
  }
  return ordered;
}

function cell(value: string) {
  return /[;"\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function money(value: number) {
  const sign = value < 0 ? "-" : "";
  const absolute = Math.abs(value);
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`;
}

export function pluggyStatementCsv(transactions: PluggyTransaction[]) {
  const lines = transactions.map(toLine).filter((line): line is Line => line !== null);
  const days = new Map<string, Line[]>();
  for (const line of lines) days.set(line.day, [...(days.get(line.day) ?? []), line]);
  const ordered = [...days.keys()].sort().flatMap((day) => chainDay(days.get(day)!));
  const rows = ordered.map((line) =>
    [
      line.day,
      cell(line.description),
      cell(line.detail),
      money(line.cents),
      line.balance == null ? "" : money(line.balance),
      line.id,
    ].join(";"),
  );
  return {
    csv: ["Date;Description;Detail;Amount;Balance;Transaction ID", ...rows].join("\r\n") + "\r\n",
    count: rows.length,
  };
}
