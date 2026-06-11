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

export function RelatoriosView() {
  const [range, setRange] = useState("Últimos 6 meses");
  const avgIncome = monthlyFlow.reduce((s, x) => s + x.income, 0) / monthlyFlow.length;
  const avgExpense = monthlyFlow.reduce((s, x) => s + x.expense, 0) / monthlyFlow.length;
  const saveRate = ((avgIncome - avgExpense) / avgIncome) * 100;
  const catTotal = categoriesTrend.reduce((s, c) => s + c.value, 0);

  return (
    <div className="mf-page mf-fade">
      <PageHeader title="Relatórios" sub="Últimos 6 meses · jan – jun de 2026">
        <Select value={range} options={["Últimos 6 meses", "Este ano", "Ano anterior"]} onChange={setRange} icon="bars" />
        <button className="mf-btn">
          <Icon name="bars" size={16} />
          Exportar PDF
        </button>
      </PageHeader>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
        <Stat label="Receita média / mês" span={4}>
          <Money value={avgIncome} size={25} weight={700} display dimOpacity={0.45} color="var(--pos)" />
        </Stat>
        <Stat label="Despesa média / mês" span={4}>
          <Money value={avgExpense} size={25} weight={700} display dimOpacity={0.45} color="var(--neg)" />
        </Stat>
        <Stat label="Taxa de poupança" span={4} foot="Quanto da renda você guarda">
          <span className="mf-num" style={{ fontSize: 25, fontWeight: 700, color: "var(--accent-soft-text)" }}>{saveRate.toFixed(0)}%</span>
        </Stat>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
        <section className="mf-card" style={{ gridColumn: "span 8" }}>
          <div className="mf-clabel">
            <span className="mf-label">Fluxo de caixa</span>
            <div style={{ display: "flex", gap: 16 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "var(--muted)" }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: "var(--pos)" }} />
                Receitas
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "var(--muted)" }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: "var(--neg)" }} />
                Despesas
              </span>
            </div>
          </div>
          <CashflowBars data={monthlyFlow} />
        </section>

        <section className="mf-card" style={{ gridColumn: "span 4" }}>
          <CardLabel>Categorias vs mês anterior</CardLabel>
          <div style={{ display: "flex", flexDirection: "column", gap: 13, flex: 1, justifyContent: "center" }}>
            {categoriesTrend.map((c, i) => {
              const delta = ((c.value - c.prev) / c.prev) * 100;
              return (
                <div key={c.name}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--muted)" }}>
                      <span style={{ width: 9, height: 9, borderRadius: 3, background: `var(--donut-${i})` }} />
                      {c.name}
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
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
