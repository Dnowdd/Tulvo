import { getTranslations } from "next-intl/server";
import { ASSET_CLASS_DONUT } from "@/lib/asset-classes";
import { isoDay, monthRange } from "@/lib/dates";
import type { AssetClass } from "@/lib/generated/prisma/enums";
import { prisma } from "@/lib/prisma";

export interface HoldingDTO {
  id: string;
  name: string;
  assetClass: AssetClass;
  assetClassLabel: string;
  donut: number;
  invested: number;
  value: number;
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

export async function getPortfolio(userId: string): Promise<PortfolioData> {
  const tClasses = await getTranslations("investments.assetClasses");
  const holdings = await prisma.holding.findMany({
    where: { userId, archivedAt: null },
    orderBy: { currentValue: "desc" },
    include: { valuations: { orderBy: { date: "asc" }, select: { date: true, value: true } } },
  });

  const total = holdings.reduce((s, h) => s + h.currentValue.toNumber(), 0);
  const invested = holdings.reduce((s, h) => s + h.invested.toNumber(), 0);
  const profit = total - invested;

  const holdingSeries = holdings.map((h) =>
    h.valuations.map((v) => ({ date: isoDay(v.date), value: v.value.toNumber() })),
  );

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
    history.length >= 2 && history[history.length - 2] > 0
      ? ((total - history[history.length - 2]) / history[history.length - 2]) * 100
      : 0;

  const { start } = monthRange();
  const monthStartIso = isoDay(start);
  let monthStartValue = 0;
  for (let i = 0; i < dates.length; i++) {
    if (dates[i] < monthStartIso) monthStartValue = history[i];
    else break;
  }
  const monthPct = monthStartValue > 0 ? ((total - monthStartValue) / monthStartValue) * 100 : 0;

  const byClass = new Map<AssetClass, number>();
  for (const h of holdings) {
    byClass.set(h.assetClass, (byClass.get(h.assetClass) ?? 0) + h.currentValue.toNumber());
  }
  const classes: AllocationSlice[] = [...byClass.entries()]
    .map(([assetClass, value]) => ({
      name: tClasses(assetClass),
      value,
      donut: ASSET_CLASS_DONUT[assetClass],
    }))
    .sort((a, b) => b.value - a.value);

  const holdingDTOs: HoldingDTO[] = holdings.map((h) => {
    const value = h.currentValue.toNumber();
    const investedVal = h.invested.toNumber();
    const series = h.valuations;
    const prev = series.length >= 2 ? series[series.length - 2].value.toNumber() : null;
    const dayPctHolding = prev && prev > 0 ? ((value - prev) / prev) * 100 : 0;
    return {
      id: h.id,
      name: h.name,
      assetClass: h.assetClass,
      assetClassLabel: tClasses(h.assetClass),
      donut: ASSET_CLASS_DONUT[h.assetClass],
      invested: investedVal,
      value,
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
