"use client";

import { useMemo, useState } from "react";
import { TrendChart } from "@/components/charts/TrendChart";
import { Delta } from "@/components/ui/Delta";
import { Guilloche } from "@/components/ui/Guilloche";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { fmt0 } from "@/lib/format";
import type { NetWorthBreakdown, NetWorthPoint } from "@/lib/net-worth";
import { card, label } from "@/lib/ui";

type Period = "mes" | "ano" | "tudo";

const periodOptions = [
  { value: "mes", label: "Mês" },
  { value: "ano", label: "Ano" },
  { value: "tudo", label: "Tudo" },
] as const;

const periodDays: Record<Period, number | null> = { mes: 30, ano: 365, tudo: null };
const periodCaption: Record<Period, string> = {
  mes: "nos últimos 30 dias",
  ano: "nos últimos 12 meses",
  tudo: "desde o início",
};

interface PatrimonioCardProps {
  netWorth: NetWorthBreakdown;
  history: NetWorthPoint[];
}

export function PatrimonioCard({ netWorth, history }: PatrimonioCardProps) {
  const [period, setPeriod] = useState<Period>("mes");

  const points = useMemo(() => {
    const days = periodDays[period];
    if (days == null) return history;
    const cutoff = new Date();
    cutoff.setUTCDate(cutoff.getUTCDate() - days);
    const cutoffIso = cutoff.toISOString().slice(0, 10);
    return history.filter((point) => point.date >= cutoffIso);
  }, [history, period]);

  const series = points.map((point) => point.total);
  const first = series[0] ?? netWorth.total;
  const deltaAbs = netWorth.total - first;
  const deltaPct = first !== 0 ? (deltaAbs / Math.abs(first)) * 100 : 0;

  const splits: [string, number][] = [
    ["Contas", netWorth.accountsTotal],
    ["Cofrinhos", netWorth.cofrinhosTotal],
    ["Investimentos", netWorth.investmentsTotal],
    ["Cartões", -netWorth.cardsDebt],
  ];

  return (
    <section className={`${card} mf-note relative col-span-12 justify-between overflow-hidden lg:col-span-7`}>
      <Guilloche />
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className={label}>Patrimônio total</span>
          <div className="mt-2.5">
            <Money value={netWorth.total} size={48} weight={700} display dimOpacity={0.55} />
          </div>
          <div className="mt-2.75 flex items-center gap-2.5">
            {series.length >= 2 ? (
              <>
                <Delta pct={deltaPct} />
                <span className="text-[13px] text-muted">
                  {deltaAbs >= 0 ? "+" : "−"}
                  {fmt0(Math.abs(deltaAbs))} {periodCaption[period]}
                </span>
              </>
            ) : (
              <span className="text-[13px] text-muted">O histórico aparece conforme você usa o app</span>
            )}
          </div>
        </div>
        <Segmented value={period} options={periodOptions} onChange={setPeriod} />
      </div>
      <div key={period} className="relative mt-5 mb-3.5 motion-safe:animate-fade">
        {series.length >= 2 ? (
          <TrendChart data={series} />
        ) : (
          <div className="flex h-26 items-center justify-center text-[13px] text-faint">
            Sem histórico suficiente para o gráfico ainda
          </div>
        )}
      </div>
      <div className="relative grid grid-cols-2 gap-x-7 gap-y-3 border-t border-border pt-3.5 sm:flex">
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
