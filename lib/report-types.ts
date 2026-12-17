import type { TagSpend } from "@/lib/tag-math";

export type ReportPeriodKey = "6m" | "ano" | "ano-1";

export const REPORT_PERIOD_KEYS: ReportPeriodKey[] = ["6m", "ano", "ano-1"];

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
  tags: TagSpend[];
  refMonthLabel: string;
}
