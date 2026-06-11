"use client";

import { useState } from "react";
import { TrendChart } from "@/components/charts/TrendChart";
import { Delta } from "@/components/ui/Delta";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { fmt0 } from "@/lib/format";
import { accounts, cards, investmentsOverview, netWorth, trends } from "@/lib/finance-data";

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
    <section className="mf-card" style={{ gridColumn: "span 7", justifyContent: "space-between" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <span className="mf-label">Patrimônio total</span>
          <div style={{ marginTop: 10 }}>
            <Money value={netWorth} size={44} weight={700} display dimOpacity={0.45} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 11 }}>
            <Delta pct={tr.deltaPct} />
            <span style={{ fontSize: 13, color: "var(--muted)" }}>+{fmt0(tr.deltaAbs)} {tr.caption}</span>
          </div>
        </div>
        <Segmented value={period} options={periodOptions} onChange={setPeriod} />
      </div>
      <div key={period} className="mf-fade" style={{ margin: "20px 0 14px" }}>
        <TrendChart data={tr.points} />
      </div>
      <div style={{ display: "flex", gap: 28, paddingTop: 14, borderTop: "1px solid var(--border)" }}>
        {splits.map(([label, value]) => (
          <div key={label}>
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 3 }}>{label}</div>
            <Money value={value} size={15.5} weight={600} color={value < 0 ? "var(--neg)" : "var(--text)"} />
          </div>
        ))}
      </div>
    </section>
  );
}
