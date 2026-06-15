export type ReportPeriodKey = "6m" | "ano" | "ano-1";

export const REPORT_PERIODS: { value: ReportPeriodKey; label: string }[] = [
  { value: "6m", label: "Últimos 6 meses" },
  { value: "ano", label: "Este ano" },
  { value: "ano-1", label: "Ano anterior" },
];

export function parseReportPeriod(value: string | undefined): ReportPeriodKey {
  return value === "ano" || value === "ano-1" ? value : "6m";
}

export interface MonthFlow {
  m: string;
  income: number;
  expense: number;
}

export interface CategoryTrend {
  name: string;
  value: number;
  prev: number;
}

export interface ReportData {
  periodLabel: string;
  flow: MonthFlow[];
  avgIncome: number;
  avgExpense: number;
  saveRate: number;
  categories: CategoryTrend[];
  refMonthLabel: string;
}
