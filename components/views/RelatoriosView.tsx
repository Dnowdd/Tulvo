"use client";

import { useState } from "react";
import { CashflowBars } from "@/components/charts/CashflowBars";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Delta } from "@/components/ui/Delta";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { Stat } from "@/components/ui/Stat";
import { categoriesTrend, monthlyFlow } from "@/lib/finance-data";
import { btn, card, label, num, page, statGrid } from "@/lib/ui";

export function RelatoriosView() {
  const [range, setRange] = useState("Últimos 6 meses");
  const avgIncome = monthlyFlow.reduce((s, x) => s + x.income, 0) / monthlyFlow.length;
  const avgExpense = monthlyFlow.reduce((s, x) => s + x.expense, 0) / monthlyFlow.length;
  const saveRate = ((avgIncome - avgExpense) / avgIncome) * 100;
  const catTotal = categoriesTrend.reduce((s, c) => s + c.value, 0);

  return (
    <div className={page}>
      <PageHeader title="Relatórios" sub="Últimos 6 meses · jan – jun de 2026">
        <Select value={range} options={["Últimos 6 meses", "Este ano", "Ano anterior"]} onChange={setRange} icon="bars" />
        <button className={btn}>
          <Icon name="bars" size={16} />
          Exportar PDF
        </button>
      </PageHeader>

      <div className={statGrid}>
        <Stat label="Receita média / mês" span={4}>
          <Money value={avgIncome} size={25} weight={700} display dimOpacity={0.45} color="var(--pos)" />
        </Stat>
        <Stat label="Despesa média / mês" span={4}>
          <Money value={avgExpense} size={25} weight={700} display dimOpacity={0.45} color="var(--neg)" />
        </Stat>
        <Stat label="Taxa de poupança" span={4} foot="Quanto da renda você guarda">
          <span className={`${num} text-[25px] font-bold text-accent-soft-text`}>{saveRate.toFixed(0)}%</span>
        </Stat>
      </div>

      <div className={statGrid}>
        <section className={`${card} col-span-8`}>
          <div className="mb-4 flex items-center justify-between">
            <span className={label}>Fluxo de caixa</span>
            <div className="flex gap-4">
              <span className="inline-flex items-center gap-1.75 text-[12.5px] text-muted">
                <span className="size-2.5 rounded-[3px] bg-pos" />
                Receitas
              </span>
              <span className="inline-flex items-center gap-1.75 text-[12.5px] text-muted">
                <span className="size-2.5 rounded-[3px] bg-neg" />
                Despesas
              </span>
            </div>
          </div>
          <CashflowBars data={monthlyFlow} />
        </section>

        <section className={`${card} col-span-4`}>
          <CardLabel>Categorias vs mês anterior</CardLabel>
          <div className="flex flex-1 flex-col justify-center gap-3.25">
            {categoriesTrend.map((c, i) => {
              const delta = ((c.value - c.prev) / c.prev) * 100;
              return (
                <div key={c.name}>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[13px] text-muted">
                      <span className="size-2.25 rounded-[3px]" style={{ background: `var(--donut-${i})` }} />
                      {c.name}
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <Money value={c.value} size={13} weight={650} />
                      {Math.abs(delta) >= 0.5 && <Delta pct={delta} soft={false} invertColor />}
                    </span>
                  </div>
                  <Bar pct={(c.value / catTotal) * 100} color={`var(--donut-${i})`} height={5} />
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
