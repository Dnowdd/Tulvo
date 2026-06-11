"use client";

import { useState } from "react";
import { ClassDonut } from "@/components/charts/ClassDonut";
import { TrendChart } from "@/components/charts/TrendChart";
import { AddBtn } from "@/components/ui/AddBtn";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Delta } from "@/components/ui/Delta";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Segmented } from "@/components/ui/Segmented";
import { Stat } from "@/components/ui/Stat";
import { pct } from "@/lib/format";
import { portfolio } from "@/lib/finance-data";
import { btn, card, label, num, page, statGrid, txRow } from "@/lib/ui";

type Period = "30d" | "12m" | "tudo";

const periodOptions = (["30d", "12m", "tudo"] as const).map((value) => ({ value, label: value }));

const HEADERS = ["Ativo", "Valor atual", "Aplicado", "Dia", "Rentab."];

const ihGrid = "grid grid-cols-[2fr_1.1fr_1.1fr_0.85fr_0.95fr] items-center gap-4";

export function InvestimentosView() {
  const [period, setPeriod] = useState<Period>("12m");
  return (
    <div className={page}>
      <PageHeader title="Investimentos" sub="Carteira consolidada · atualizada hoje às 18h">
        <button className={btn}>
          <Icon name="trend" size={16} />
          Aportar
        </button>
        <AddBtn>Novo ativo</AddBtn>
      </PageHeader>

      <div className={statGrid}>
        <Stat label="Patrimônio investido" span={3}>
          <Money value={portfolio.total} size={25} weight={700} display dimOpacity={0.45} />
        </Stat>
        <Stat label="Total aplicado" span={3} foot="Capital aportado">
          <Money value={portfolio.invested} size={25} weight={700} display dimOpacity={0.45} />
        </Stat>
        <Stat label="Rentabilidade" span={3} foot="Desde o início">
          <Money value={portfolio.profit} size={25} weight={700} display dimOpacity={0.45} color="var(--pos)" />
          <Delta pct={portfolio.profitPct} />
        </Stat>
        <Stat label="No mês" span={3} foot="Variação em junho">
          <span className={`${num} text-[25px] font-bold text-pos`}>{pct(portfolio.monthPct)}</span>
        </Stat>
      </div>

      <div className={statGrid}>
        <section className={`${card} col-span-7`}>
          <div className="mb-4 flex items-center justify-between">
            <span className={label}>Evolução da carteira</span>
            <Segmented value={period} options={periodOptions} onChange={setPeriod} />
          </div>
          <div className="mb-2 flex items-end gap-3">
            <Money value={portfolio.total} size={26} weight={700} display dimOpacity={0.45} />
            <span className="pb-1">
              <Delta pct={portfolio.dayPct} />
            </span>
          </div>
          <div className="mt-2.5">
            <TrendChart data={portfolio.history} height={150} />
          </div>
        </section>

        <section className={`${card} col-span-5`}>
          <CardLabel>Alocação por classe</CardLabel>
          <div className="flex flex-1 items-center gap-5.5">
            <div className="relative shrink-0">
              <ClassDonut classes={portfolio.classes} total={portfolio.total} />
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[11px] text-faint">Classes</span>
                <span className={`${num} text-xl font-bold text-text`}>{portfolio.classes.length}</span>
              </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              {portfolio.classes.map((c) => (
                <div key={c.name}>
                  <div className="mb-1 flex items-center gap-2">
                    <span className="size-2.25 shrink-0 rounded-[3px]" style={{ background: `var(--donut-${c.donut})` }} />
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted">{c.name}</span>
                    <span className={`${num} text-[12.5px] font-bold text-text`}>{Math.round((c.value / portfolio.total) * 100)}%</span>
                  </div>
                  <Bar pct={(c.value / portfolio.total) * 100} color={`var(--donut-${c.donut})`} height={5} />
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      <section className={`${card} col-span-12`}>
        <CardLabel action="Exportar carteira">Meus ativos</CardLabel>
        <div className={`${ihGrid} border-b border-border px-2 pb-2.5`}>
          {HEADERS.map((header, i) => (
            <span
              key={header}
              className={`text-[11.5px] font-semibold tracking-[0.04em] text-faint uppercase ${i >= 1 ? "text-right" : "text-left"}`}
            >
              {header}
            </span>
          ))}
        </div>
        {portfolio.holdings.map((h, i) => (
          <div className={`${ihGrid} ${txRow}`} key={h.name}>
            <div className="flex min-w-0 items-center gap-3">
              <span className="size-8.5 shrink-0 rounded-[9px] opacity-90" style={{ background: `var(--donut-${i})` }} />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-text">{h.name}</div>
                <div className="text-xs text-faint">{h.type}</div>
              </div>
            </div>
            <span className="text-right">
              <Money value={h.value} size={14} weight={650} />
            </span>
            <span className="text-right">
              <Money value={h.invested} size={13.5} weight={550} color="var(--muted)" />
            </span>
            <span className={`${num} text-right text-[13px] font-semibold ${h.change >= 0 ? "text-pos" : "text-neg"}`}>{pct(h.change)}</span>
            <span className={`${num} text-right text-[13.5px] font-bold ${h.rent >= 0 ? "text-pos" : "text-neg"}`}>{pct(h.rent)}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
