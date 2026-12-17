import { formatTaxId } from "@/lib/tax-math";
import { ASSET_CODES, DEBT_CODES, type TaxAssetRow, type TaxReportData } from "@/lib/tax-types";

export type TaxExportTranslator = (key: string, values?: Record<string, string | number>) => string;

export type TaxCell = string | number | null;

export interface TaxColumn {
  label: string;
  weight: number;
  money?: boolean;
}

export interface TaxSection {
  title: string;
  note: string;
  columns: TaxColumn[];
  rows: TaxCell[][];
  total?: TaxCell[];
}

export function buildTaxSections(data: TaxReportData, t: TaxExportTranslator): TaxSection[] {
  const prevLabel = t("columns.situationOn", { date: data.previousDate });
  const currentLabel = t("columns.situationOn", { date: data.currentDate });
  const assetRow = (row: TaxAssetRow, kind: string): TaxCell[] => {
    const code = ASSET_CODES[row.codeKey];
    const detail = row.cost != null ? t(`classes.${row.detail}`) : row.detail;
    return [
      `${code.group} / ${code.code}`,
      t(`assetKinds.${kind}`),
      row.name,
      detail,
      row.previous,
      row.current,
      row.cost ?? null,
    ];
  };

  return [
    {
      title: t("sections.assets"),
      note: t("notes.assets"),
      columns: [
        { label: t("columns.groupCode"), weight: 0.8 },
        { label: t("columns.type"), weight: 1 },
        { label: t("columns.item"), weight: 1.5 },
        { label: t("columns.detail"), weight: 1.3 },
        { label: prevLabel, weight: 1.1, money: true },
        { label: currentLabel, weight: 1.1, money: true },
        { label: t("columns.cost"), weight: 1, money: true },
      ],
      rows: [
        ...data.accounts.map((row) => assetRow(row, "account")),
        ...data.jars.map((row) => assetRow(row, "jar")),
        ...data.holdings.map((row) => assetRow(row, "holding")),
        ...data.receivables.map((row) => assetRow(row, "receivable")),
      ],
      total: [t("total"), "", "", "", data.assetTotals.previous, data.assetTotals.current, null],
    },
    {
      title: t("sections.debts"),
      note: t("notes.debts"),
      columns: [
        { label: t("columns.code"), weight: 0.7 },
        { label: t("columns.creditor"), weight: 1.6 },
        { label: t("columns.detail"), weight: 1.8 },
        { label: prevLabel, weight: 1.1, money: true },
        { label: currentLabel, weight: 1.1, money: true },
      ],
      rows: data.debts.map((row) => [DEBT_CODES[row.codeKey], row.name, row.detail ?? "", row.previous, row.current]),
      total: [t("total"), "", "", data.debtTotals.previous, data.debtTotals.current],
    },
    {
      title: t("sections.income"),
      note: t("notes.income"),
      columns: [
        { label: t("columns.type"), weight: 1.1 },
        { label: t("columns.payer"), weight: 2 },
        { label: t("columns.category"), weight: 1.3 },
        { label: t("columns.entries"), weight: 0.7 },
        { label: t("columns.received"), weight: 1.1, money: true },
      ],
      rows: data.income.map((row) => [
        t(`incomeKinds.${row.kind}`),
        row.payer,
        row.category ?? "",
        row.count,
        row.total,
      ]),
      total: [t("total"), "", "", "", data.incomeTotals.salary + data.incomeTotals.other + data.incomeTotals.yield],
    },
    {
      title: t("sections.payments"),
      note: t("notes.payments"),
      columns: [
        { label: t("columns.type"), weight: 1 },
        { label: t("columns.payee"), weight: 2 },
        { label: t("columns.taxId"), weight: 1.4 },
        { label: t("columns.entries"), weight: 0.7 },
        { label: t("columns.paid"), weight: 1.1, money: true },
      ],
      rows: [...data.deductible]
        .sort((a, b) => (a.role === b.role ? b.total - a.total : a.role === "health" ? -1 : 1))
        .map((row) => [
          t(`roles.${row.role}`),
          row.payee,
          row.taxId ? formatTaxId(row.taxId) : "",
          row.count,
          row.total,
        ]),
      total: [t("total"), "", "", "", data.deductibleTotals.health + data.deductibleTotals.education],
    },
  ];
}

const csvMoney = (value: number) => value.toFixed(2).replace(".", ",");

function csvCell(cell: TaxCell, money: boolean) {
  if (cell == null) return "";
  const text = typeof cell === "number" ? (money ? csvMoney(cell) : String(cell)) : cell;
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function taxSectionsToCsv(title: string, disclaimer: string, sections: TaxSection[]) {
  const lines: string[] = [csvCell(title, false), csvCell(disclaimer, false)];
  for (const section of sections) {
    lines.push("", csvCell(section.title, false), csvCell(section.note, false));
    lines.push(section.columns.map((column) => csvCell(column.label, false)).join(";"));
    const rows = section.total && section.rows.length ? [...section.rows, section.total] : section.rows;
    for (const row of rows) {
      lines.push(row.map((cell, index) => csvCell(cell, Boolean(section.columns[index]?.money))).join(";"));
    }
  }
  return "\uFEFF" + lines.join("\r\n");
}
