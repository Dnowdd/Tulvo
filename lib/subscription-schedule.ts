export type IntervalUnit = "WEEK" | "MONTH" | "YEAR";
export type IntroKind = "FREE" | "PREPAID" | "DISCOUNT";

export interface ScheduleInput {
  amount: number;
  intervalUnit: IntervalUnit;
  intervalCount: number;
  billingDay: number;
  nextChargeDate: string;
  introKind: IntroKind | null;
  introAmount: number | null;
  introEndsAt: string | null;
}

const DAY_MS = 86_400_000;

function toDate(iso: string) {
  return new Date(`${iso}T00:00:00.000Z`);
}

function toIso(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function addInterval(iso: string, unit: IntervalUnit, count: number, billingDay: number) {
  const date = toDate(iso);
  if (unit === "WEEK") return toIso(new Date(date.getTime() + 7 * count * DAY_MS));
  const month = date.getUTCMonth() + (unit === "MONTH" ? count : 12 * count);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), month + 1, 0)).getUTCDate();
  return toIso(new Date(Date.UTC(date.getUTCFullYear(), month, Math.min(billingDay, lastDay))));
}

export function subtractInterval(iso: string, unit: IntervalUnit, count: number, billingDay: number) {
  return addInterval(iso, unit, -count, billingDay);
}

export function chargeAmountOn(input: ScheduleInput, iso: string) {
  if (input.introKind && input.introEndsAt && iso < input.introEndsAt) {
    return input.introKind === "DISCOUNT" ? (input.introAmount ?? input.amount) : 0;
  }
  return input.amount;
}

export function monthlyEquivalent(amount: number, unit: IntervalUnit, count: number) {
  const perMonth = unit === "WEEK" ? (amount * 52) / 12 : unit === "MONTH" ? amount : amount / 12;
  return perMonth / Math.max(1, count);
}

export function projectCharges(input: ScheduleInput, from: string, to: string, limit = 60) {
  const charges: { date: string; amount: number }[] = [];
  let date = input.nextChargeDate;
  while (date <= to && charges.length < limit) {
    if (date >= from) charges.push({ date, amount: chargeAmountOn(input, date) });
    date = addInterval(date, input.intervalUnit, input.intervalCount, input.billingDay);
  }
  return charges;
}

export function daysBetween(from: string, to: string) {
  return Math.round((toDate(to).getTime() - toDate(from).getTime()) / DAY_MS);
}

export function intervalLabel(unit: IntervalUnit, count: number) {
  if (count === 1) return unit === "WEEK" ? "por semana" : unit === "MONTH" ? "por mês" : "por ano";
  const names = { WEEK: "semanas", MONTH: "meses", YEAR: "anos" };
  return `a cada ${count} ${names[unit]}`;
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export function shortDate(iso: string) {
  const date = toDate(iso);
  return `${String(date.getUTCDate()).padStart(2, "0")} ${MONTHS[date.getUTCMonth()]}`;
}

export function fullDate(iso: string) {
  const date = toDate(iso);
  return `${shortDate(iso)} ${date.getUTCFullYear()}`;
}

export function billingRule(unit: IntervalUnit, billingDay: number, nextChargeDate: string) {
  const date = toDate(nextChargeDate);
  if (unit === "WEEK") {
    const day = date.getUTCDay();
    return `${day === 0 || day === 6 ? "Todo" : "Toda"} ${WEEKDAYS[day]}`;
  }
  if (unit === "YEAR") return `Todo ${billingDay} de ${MONTHS[date.getUTCMonth()]}`;
  return `Todo dia ${billingDay}`;
}

export function relativeDays(days: number) {
  if (days < -1) return `há ${-days} dias`;
  if (days === -1) return "ontem";
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  return `em ${days} dias`;
}
