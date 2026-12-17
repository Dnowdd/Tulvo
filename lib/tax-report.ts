import "server-only";
import type { Locale } from "@/i18n/config";
import { prisma } from "@/lib/prisma";
import {
  availableTaxYears,
  balanceAt,
  cofrinhoDelta,
  groupDeductible,
  groupIncome,
  openAt,
  parseTaxYear,
  resolveDeductibleMapping,
  roleOf,
  round2,
  sumNullable,
  valueAt,
  yearCutoff,
  yearStart,
  type DeductibleMapping,
} from "@/lib/tax-math";
import { ASSET_CLASS_CODE, type TaxAssetRow, type TaxDebtRow, type TaxReportData } from "@/lib/tax-types";

const amount = (value: { toNumber(): number }) => value.toNumber();

function dateLabel(date: Date, locale: Locale) {
  return date.toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
}

function savedTaxIds(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter((entry): entry is [string, string] => {
      return typeof entry[1] === "string";
    }),
  );
}

export async function getTaxYears(userId: string, today = new Date()) {
  const [tx, card] = await Promise.all([
    prisma.transaction.aggregate({ where: { userId }, _min: { date: true } }),
    prisma.cardExpense.aggregate({ where: { userId }, _min: { date: true } }),
  ]);
  const dates = [tx._min.date, card._min.date].filter((date): date is Date => date != null);
  const earliest = dates.length ? new Date(Math.min(...dates.map((date) => date.getTime()))) : null;
  return availableTaxYears(earliest, today);
}

export async function getTaxReport(
  userId: string,
  rawYear: string | undefined,
  locale: Locale,
): Promise<TaxReportData> {
  const today = new Date();
  const years = await getTaxYears(userId, today);
  const year = parseTaxYear(rawYear, years, today);
  const start = yearStart(year);
  const cutoff = yearCutoff(year);
  const previousCutoff = yearCutoff(year - 1);
  const inProgress = cutoff.getTime() > today.getTime();

  const [accounts, later, jars, holdings, debts, income, expenses, cardExpenses, categories, settings] =
    await Promise.all([
      prisma.bankAccount.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, bank: true, type: true, balance: true, archivedAt: true },
      }),
      prisma.transaction.findMany({
        where: { userId, date: { gte: previousCutoff } },
        select: { accountId: true, date: true, amount: true },
      }),
      prisma.cofrinho.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          balance: true,
          movements: { where: { date: { gte: previousCutoff } }, select: { date: true, amount: true, kind: true } },
        },
      }),
      prisma.holding.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          assetClass: true,
          invested: true,
          currentValue: true,
          archivedAt: true,
          valuations: { where: { date: { lt: cutoff } }, select: { date: true, value: true } },
        },
      }),
      prisma.debt.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          kind: true,
          counterpart: true,
          description: true,
          amount: true,
          createdAt: true,
          settledAt: true,
          loanLink: { select: { debtId: true } },
        },
      }),
      prisma.transaction.findMany({
        where: { userId, kind: "ENTRADA", date: { gte: start, lt: cutoff } },
        select: {
          description: true,
          amount: true,
          merchantId: true,
          merchant: { select: { name: true } },
          category: { select: { name: true } },
        },
      }),
      prisma.transaction.findMany({
        where: { userId, kind: "SAIDA", date: { gte: start, lt: cutoff } },
        select: {
          description: true,
          amount: true,
          categoryId: true,
          merchantId: true,
          merchant: { select: { name: true } },
        },
      }),
      prisma.cardExpense.findMany({
        where: { userId, date: { gte: start, lt: cutoff } },
        select: {
          description: true,
          amount: true,
          categoryId: true,
          merchantId: true,
          merchant: { select: { name: true } },
        },
      }),
      prisma.category.findMany({
        where: { userId, kind: "DESPESA" },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.taxSettings.findUnique({ where: { userId } }),
    ]);

  const laterByAccount = new Map<string, { date: Date; amount: number }[]>();
  for (const row of later) {
    const list = laterByAccount.get(row.accountId) ?? [];
    list.push({ date: row.date, amount: amount(row.amount) });
    laterByAccount.set(row.accountId, list);
  }

  const accountRows: TaxAssetRow[] = accounts
    .map((account) => {
      const movements = laterByAccount.get(account.id) ?? [];
      const current = amount(account.balance);
      return {
        id: account.id,
        name: account.name,
        detail: account.bank,
        codeKey: account.type === "POUPANCA" ? ("savings" as const) : ("checking" as const),
        previous: balanceAt(current, movements, previousCutoff),
        current: balanceAt(current, movements, cutoff),
      };
    })
    .filter((row) => row.previous !== 0 || row.current !== 0);

  const jarRows: TaxAssetRow[] = jars
    .map((jar) => {
      const movements = jar.movements.map((movement) => ({
        date: movement.date,
        amount: cofrinhoDelta(movement.kind, amount(movement.amount)),
      }));
      const current = amount(jar.balance);
      return {
        id: jar.id,
        name: jar.name,
        detail: "",
        codeKey: "jar" as const,
        previous: balanceAt(current, movements, previousCutoff),
        current: balanceAt(current, movements, cutoff),
      };
    })
    .filter((row) => row.previous !== 0 || row.current !== 0);

  const holdingRows: TaxAssetRow[] = holdings
    .map((holding) => {
      const valuations = holding.valuations.map((valuation) => ({
        date: valuation.date,
        amount: amount(valuation.value),
      }));
      const live = holding.archivedAt == null ? round2(amount(holding.currentValue)) : null;
      const archivedBefore = (at: Date) => holding.archivedAt != null && holding.archivedAt.getTime() < at.getTime();
      return {
        id: holding.id,
        name: holding.name,
        detail: holding.assetClass,
        codeKey: ASSET_CLASS_CODE[holding.assetClass] ?? "other",
        previous: archivedBefore(previousCutoff) ? null : valueAt(valuations, previousCutoff),
        current: archivedBefore(cutoff) ? null : inProgress ? live : valueAt(valuations, cutoff),
        cost: round2(amount(holding.invested)),
      };
    })
    .filter((row) => row.previous != null || row.current != null);

  const debtAt = (debt: (typeof debts)[number], at: Date) =>
    openAt(debt.createdAt, debt.settledAt, at) ? round2(amount(debt.amount)) : 0;

  const receivableRows: TaxAssetRow[] = debts
    .filter((debt) => debt.kind === "A_RECEBER")
    .map((debt) => ({
      id: debt.id,
      name: debt.counterpart,
      detail: debt.description ?? "",
      codeKey: "loanGiven" as const,
      previous: debtAt(debt, previousCutoff),
      current: debtAt(debt, cutoff),
    }))
    .filter((row) => row.previous !== 0 || row.current !== 0);

  const debtRows: TaxDebtRow[] = debts
    .filter((debt) => debt.kind === "A_PAGAR")
    .map((debt) => ({
      id: debt.id,
      name: debt.counterpart,
      detail: debt.description,
      codeKey: debt.loanLink ? ("bank" as const) : ("person" as const),
      previous: debtAt(debt, previousCutoff),
      current: debtAt(debt, cutoff),
    }))
    .filter((row) => row.previous !== 0 || row.current !== 0);

  const assets = [...accountRows, ...jarRows, ...holdingRows, ...receivableRows];

  const incomeGroups = groupIncome(
    income.map((row) => ({
      description: row.description,
      amount: amount(row.amount),
      merchantId: row.merchantId,
      merchantName: row.merchant?.name ?? null,
      categoryName: row.category?.name ?? null,
    })),
  );

  const saved: DeductibleMapping | null = settings
    ? { health: settings.healthCategoryIds, education: settings.educationCategoryIds }
    : null;
  const mapping = resolveDeductibleMapping(saved, categories);
  const deductible = groupDeductible(
    [
      ...expenses.map((row) => ({
        description: row.description,
        spent: -amount(row.amount),
        categoryId: row.categoryId,
        merchantId: row.merchantId,
        merchantName: row.merchant?.name ?? null,
      })),
      ...cardExpenses.map((row) => ({
        description: row.description,
        spent: amount(row.amount),
        categoryId: row.categoryId,
        merchantId: row.merchantId,
        merchantName: row.merchant?.name ?? null,
      })),
    ],
    mapping,
    savedTaxIds(settings?.providerTaxIds),
  );

  const incomeTotal = (kind: string) =>
    round2(incomeGroups.filter((group) => group.kind === kind).reduce((sum, group) => sum + group.total, 0));
  const deductibleTotal = (role: string) =>
    round2(deductible.filter((group) => group.role === role).reduce((sum, group) => sum + group.total, 0));

  return {
    year,
    years,
    inProgress,
    previousDate: dateLabel(new Date(Date.UTC(year - 1, 11, 31)), locale),
    currentDate: dateLabel(new Date(Date.UTC(year, 11, 31)), locale),
    accounts: accountRows,
    jars: jarRows,
    holdings: holdingRows,
    receivables: receivableRows,
    assetTotals: {
      previous: sumNullable(assets.map((row) => row.previous)),
      current: sumNullable(assets.map((row) => row.current)),
    },
    debts: debtRows,
    debtTotals: {
      previous: sumNullable(debtRows.map((row) => row.previous)),
      current: sumNullable(debtRows.map((row) => row.current)),
    },
    income: incomeGroups,
    incomeTotals: { salary: incomeTotal("salary"), other: incomeTotal("other"), yield: incomeTotal("yield") },
    deductible,
    deductibleTotals: { health: deductibleTotal("health"), education: deductibleTotal("education") },
    categories: categories.map((category) => ({ ...category, role: roleOf(mapping, category.id) })),
    mappingSaved: settings != null,
  };
}
