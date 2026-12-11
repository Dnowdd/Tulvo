import type { Locale } from "@/i18n/config";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function dayLabel(date: Date, locale: Locale = "pt-BR") {
  const day = String(date.getUTCDate()).padStart(2, "0");
  return locale === "en-US" ? `${MONTHS_EN[date.getUTCMonth()]} ${day}` : `${day} ${MONTHS[date.getUTCMonth()]}`;
}

export function weekdayLabel(date: Date, locale: Locale = "pt-BR") {
  const weekday = date.toLocaleDateString(locale, { weekday: "long", timeZone: "UTC" });
  return weekday.charAt(0).toUpperCase() + weekday.slice(1);
}

export function monthName(monthIndex: number, locale: Locale = "pt-BR", style: "long" | "short" = "long") {
  const name = new Date(Date.UTC(2000, monthIndex, 1)).toLocaleDateString(locale, { month: style, timeZone: "UTC" });
  return name.replace(".", "");
}

export function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function parseDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Data inválida.");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Data inválida.");
  return date;
}

export function todayUtc() {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

const FULL_MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

export function monthRange(ref = new Date(), locale: Locale = "pt-BR") {
  const y = ref.getUTCFullYear();
  const m = ref.getUTCMonth();
  return {
    start: new Date(Date.UTC(y, m, 1)),
    end: new Date(Date.UTC(y, m + 1, 1)),
    prevStart: new Date(Date.UTC(y, m - 1, 1)),
    prevEnd: new Date(Date.UTC(y, m, 1)),
    label: locale === "en-US" ? `${monthName(m, locale)} ${y}` : `${FULL_MONTHS[m]} de ${y}`,
  };
}
