"use client";

import { useState } from "react";
import { TrendChart } from "@/components/charts/TrendChart";
import { Delta } from "@/components/ui/Delta";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { fmt0 } from "@/lib/format";
import { accounts, cards, investmentsOverview, netWorth, trends } from "@/lib/finance-data";
import { card, label } from "@/lib/ui";

type Period = keyof typeof trends;

const periodOptions = (Object.keys(trends) as Period[]).map((key) => ({
  value: key,
  label: trends[key].label,
}));

export function PatrimonioCard() {
  const [period, setPeriod] = useState<Period>("mes");
  const tr = trends[period];
  const splits: [string, number][] = [
    ["Contas", accounts.reduce((s, a) => s + a.balance, 0)],
    ["Investimentos", investmentsOverview.total],
    ["Cartões", -cards.reduce((s, c) => s + c.used, 0)],
  ];
  return (
    <section className={`${card} col-span-7 justify-between`}>
      <div className="flex items-start justify-between">
        <div>
          <span className={label}>Patrimônio total</span>
          <div className="mt-2.5">
            <Money value={netWorth} size={44} weight={700} display dimOpacity={0.45} />
          </div>
          <div className="mt-2.75 flex items-center gap-2.5">
            <Delta pct={tr.deltaPct} />
            <span className="text-[13px] text-muted">+{fmt0(tr.deltaAbs)} {tr.caption}</span>
          </div>
        </div>
        <Segmented value={period} options={periodOptions} onChange={setPeriod} />
      </div>
      <div key={period} className="mt-5 mb-3.5 motion-safe:animate-fade">
        <TrendChart data={tr.points} />
      </div>
      <div className="flex gap-7 border-t border-border pt-3.5">
        {splits.map(([title, value]) => (
          <div key={title}>
            <div className="mb-0.75 text-xs text-muted">{title}</div>
            <Money value={value} size={15.5} weight={600} color={value < 0 ? "var(--neg)" : "var(--text)"} />
          </div>
        ))}
      </div>
    </section>
  );
}
