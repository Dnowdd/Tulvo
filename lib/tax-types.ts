import type { DeductibleRole, IncomeKind, PayeeGroup } from "@/lib/tax-math";

export type AssetCodeKey =
  "checking" | "savings" | "fixedIncome" | "stocks" | "realEstateFunds" | "crypto" | "other" | "jar" | "loanGiven";

export const ASSET_CODES: Record<AssetCodeKey, { group: string; code: string }> = {
  checking: { group: "06", code: "01" },
  savings: { group: "04", code: "01" },
  fixedIncome: { group: "04", code: "02" },
  stocks: { group: "03", code: "01" },
  realEstateFunds: { group: "07", code: "03" },
  crypto: { group: "08", code: "01/02" },
  other: { group: "99", code: "99" },
  jar: { group: "04", code: "02" },
  loanGiven: { group: "05", code: "01" },
};

export const ASSET_CLASS_CODE: Record<string, AssetCodeKey> = {
  RENDA_FIXA: "fixedIncome",
  RENDA_VARIAVEL: "stocks",
  FIIS: "realEstateFunds",
  CRIPTO: "crypto",
  OUTROS: "other",
};

export type DebtCodeKey = "bank" | "person";

export const DEBT_CODES: Record<DebtCodeKey, string> = { bank: "11", person: "13/14" };

export interface TaxAssetRow {
  id: string;
  name: string;
  detail: string;
  codeKey: AssetCodeKey;
  previous: number | null;
  current: number | null;
  cost?: number;
}

export interface TaxDebtRow {
  id: string;
  name: string;
  detail: string | null;
  codeKey: DebtCodeKey;
  previous: number;
  current: number;
}

export interface TaxIncomeRow {
  key: string;
  payer: string;
  category: string | null;
  kind: IncomeKind;
  total: number;
  count: number;
}

export interface TaxCategoryOption {
  id: string;
  name: string;
  role: DeductibleRole | null;
}

export interface TaxReportData {
  year: number;
  years: number[];
  inProgress: boolean;
  previousDate: string;
  currentDate: string;
  accounts: TaxAssetRow[];
  jars: TaxAssetRow[];
  holdings: TaxAssetRow[];
  receivables: TaxAssetRow[];
  assetTotals: { previous: number; current: number };
  debts: TaxDebtRow[];
  debtTotals: { previous: number; current: number };
  income: TaxIncomeRow[];
  incomeTotals: Record<IncomeKind, number>;
  deductible: PayeeGroup[];
  deductibleTotals: Record<DeductibleRole, number>;
  categories: TaxCategoryOption[];
  mappingSaved: boolean;
}

export const EDUCATION_CAP = 3561.5;
export const ASSET_MIN = 140;
export const DEBT_MIN = 5000;
