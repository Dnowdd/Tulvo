import { getTranslations } from "next-intl/server";
import { ASSET_CLASS_DONUT } from "@/lib/asset-classes";
import { isoDay, monthRange } from "@/lib/dates";
import type { AssetClass } from "@/lib/generated/prisma/enums";
import { pluggyEnabled } from "@/lib/pluggy/config";
import { effectiveHoldingValue, investmentValueFields } from "@/lib/pluggy/holding-value";
import { prisma } from "@/lib/prisma";

export interface HoldingDTO {
  id: string;
  name: string;
  assetClass: AssetClass;
  assetClassLabel: string;
  donut: number;
  invested: number;
  value: number;
  manualValue: number;
  valueSource: "local" | "bank";
  dayPct: number;
  rentPct: number;
}

export interface AllocationSlice {
  name: string;
  value: number;
  donut: number;
}

export interface PortfolioData {
  total: number;
  invested: number;
  profit: number;
  profitPct: number;
  dayPct: number;
  monthPct: number;
  history: number[];
  classes: AllocationSlice[];
  holdings: HoldingDTO[];
}

export async function getHoldingInvestmentScope(userId: string) {
  if (!pluggyEnabled()) return null;
  return prisma.pluggySettings.findUnique({
    where: { userId },
    select: { clientId: true, itemIds: true },
  });
}

export async function getPortfolio(userId: string): Promise<PortfolioData> {
  const tClasses = await getTranslations("investments.assetClasses");
  const scope = await getHoldingInvestmentScope(userId);
  const holdings = (
    await prisma.holding.findMany({
      where: { userId, archivedAt: null },
      include: {
        investmentLink: { select: { ...investmentValueFields, investmentId: true } },
        valuations: { orderBy: { date: "asc" }, select: { date: true, value: true } },
        bankValuations: {
          where: { itemId: { in: scope?.itemIds ?? [] } },
          orderBy: { date: "asc" },
          select: { itemId: true, investmentId: true, date: true, value: true },
        },
      },
    })
  )
    .map((holding) => ({ ...holding, effective: effectiveHoldingValue(holding, scope) }))
    .sort((left, right) => right.effective.value - left.effective.value || left.id.localeCompare(right.id));

  const total = holdings.reduce((s, h) => s + h.effective.value, 0);
  const invested = holdings.reduce((s, h) => s + h.invested.toNumber(), 0);
  const profit = total - invested;

  const series = holdings.map((holding) => {
    const bank =
      holding.effective.valueSource === "bank"
        ? holding.bankValuations.filter(
            ({ itemId, investmentId }) =>
              itemId === holding.investmentLink?.itemId && investmentId === holding.investmentLink.investmentId,
          )
        : [];
    const manual = bank.length ? holding.valuations.filter(({ date }) => date < bank[0].date) : holding.valuations;
    return {
      bank,
      history: [...manual, ...bank].map(({ date, value }) => ({ date: isoDay(date), value: value.toNumber() })),
    };
  });
  const holdingSeries = series.map(({ history }) => history);

  const dateSet = new Set<string>();
  holdingSeries.forEach((series) => series.forEach((point) => dateSet.add(point.date)));
  const dates = [...dateSet].sort();

  const history = dates.map((date) => {
    let sum = 0;
    for (const series of holdingSeries) {
      let last = 0;
      for (const point of series) {
        if (point.date <= date) last = point.value;
        else break;
      }
      sum += last;
    }
    return sum;
  });

  const dayPct =
    history.length >= 2 &&
    history[history.length - 2] > 0 &&
    holdings.every(
      ({ effective }, index) =>
        effective.valueSource !== "bank" ||
        (series[index].bank.length > 0 && isoDay(series[index].bank[0].date) <= dates[dates.length - 2]),
    )
      ? ((total - history[history.length - 2]) / history[history.length - 2]) * 100
      : 0;

  const { start } = monthRange();
  const monthStartIso = isoDay(start);
  let monthStartValue = 0;
  for (let i = 0; i < dates.length; i++) {
    if (dates[i] < monthStartIso) monthStartValue = history[i];
    else break;
  }
  const bankPresentAtMonthStart = holdings.every(
    ({ effective }, index) =>
      effective.valueSource !== "bank" ||
      (series[index].bank.length > 0 && isoDay(series[index].bank[0].date) < monthStartIso),
  );
  const monthPct =
    monthStartValue > 0 && bankPresentAtMonthStart ? ((total - monthStartValue) / monthStartValue) * 100 : 0;

  const byClass = new Map<AssetClass, number>();
  for (const h of holdings) {
    byClass.set(h.assetClass, (byClass.get(h.assetClass) ?? 0) + h.effective.value);
  }
  const classes: AllocationSlice[] = [...byClass.entries()]
    .map(([assetClass, value]) => ({
      name: tClasses(assetClass),
      value,
      donut: ASSET_CLASS_DONUT[assetClass],
    }))
    .sort((a, b) => b.value - a.value);

  const holdingDTOs: HoldingDTO[] = holdings.map((h, index) => {
    const { value, manualValue, valueSource } = h.effective;
    const investedVal = h.invested.toNumber();
    const recent = valueSource === "bank" ? series[index].bank : h.valuations;
    const prev = recent.length >= 2 ? recent[recent.length - 2].value.toNumber() : null;
    const dayPctHolding = prev && prev > 0 ? ((value - prev) / prev) * 100 : 0;
    return {
      id: h.id,
      name: h.name,
      assetClass: h.assetClass,
      assetClassLabel: tClasses(h.assetClass),
      donut: ASSET_CLASS_DONUT[h.assetClass],
      invested: investedVal,
      value,
      manualValue,
      valueSource,
      dayPct: dayPctHolding,
      rentPct: investedVal > 0 ? ((value - investedVal) / investedVal) * 100 : 0,
    };
  });

  return {
    total,
    invested,
    profit,
    profitPct: invested > 0 ? (profit / invested) * 100 : 0,
    dayPct,
    monthPct,
    history,
    classes,
    holdings: holdingDTOs,
  };
}
