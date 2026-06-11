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

type Period = "30d" | "12m" | "tudo";

const periodOptions = (["30d", "12m", "tudo"] as const).map((value) => ({ value, label: value }));

const HEADERS = ["Ativo", "Valor atual", "Aplicado", "Dia", "Rentab."];

export function InvestimentosView() {
  const [period, setPeriod] = useState<Period>("12m");
  return (
    <div className="mf-page mf-fade">
      <PageHeader title="Investimentos" sub="Carteira consolidada · atualizada hoje às 18h">
        <button className="mf-btn">
          <Icon name="trend" size={16} />
          Aportar
        </button>
        <AddBtn>Novo ativo</AddBtn>
      </PageHeader>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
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
          <span className="mf-num" style={{ fontSize: 25, fontWeight: 700, color: "var(--pos)" }}>{pct(portfolio.monthPct)}</span>
        </Stat>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
        <section className="mf-card" style={{ gridColumn: "span 7" }}>
          <div className="mf-clabel">
            <span className="mf-label">Evolução da carteira</span>
            <Segmented value={period} options={periodOptions} onChange={setPeriod} />
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 12, marginBottom: 8 }}>
            <Money value={portfolio.total} size={26} weight={700} display dimOpacity={0.45} />
            <span style={{ paddingBottom: 4 }}>
              <Delta pct={portfolio.dayPct} />
            </span>
          </div>
          <div style={{ marginTop: 10 }}>
            <TrendChart data={portfolio.history} height={150} />
          </div>
        </section>

        <section className="mf-card" style={{ gridColumn: "span 5" }}>
          <CardLabel>Alocação por classe</CardLabel>
          <div style={{ display: "flex", alignItems: "center", gap: 22, flex: 1 }}>
            <div style={{ position: "relative", flexShrink: 0 }}>
              <ClassDonut classes={portfolio.classes} total={portfolio.total} />
              <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                <span style={{ fontSize: 11, color: "var(--faint)" }}>Classes</span>
                <span className="mf-num" style={{ fontSize: 20, fontWeight: 700, color: "var(--text)" }}>{portfolio.classes.length}</span>
              </div>
            </div>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
              {portfolio.classes.map((c) => (
                <div key={c.name}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <span style={{ width: 9, height: 9, borderRadius: 3, background: `var(--donut-${c.donut})`, flexShrink: 0 }} />
                    <span style={{ fontSize: 12.5, color: "var(--muted)", flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.name}</span>
                    <span className="mf-num" style={{ fontSize: 12.5, fontWeight: 700, color: "var(--text)" }}>{Math.round((c.value / portfolio.total) * 100)}%</span>
                  </div>
                  <Bar pct={(c.value / portfolio.total) * 100} color={`var(--donut-${c.donut})`} height={5} />
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      <section className="mf-card" style={{ gridColumn: "span 12" }}>
        <CardLabel action="Exportar carteira">Meus ativos</CardLabel>
        <div className="mf-ih" style={{ padding: "0 8px 10px", borderBottom: "1px solid var(--border)" }}>
          {HEADERS.map((header, i) => (
            <span key={header} style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--faint)", textAlign: i >= 1 ? "right" : "left" }}>{header}</span>
          ))}
        </div>
        {portfolio.holdings.map((h, i) => (
          <div className="mf-ih mf-tx-row" key={h.name}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
              <span style={{ width: 34, height: 34, borderRadius: 9, background: `var(--donut-${i})`, opacity: 0.9, flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{h.name}</div>
                <div style={{ fontSize: 12, color: "var(--faint)" }}>{h.type}</div>
              </div>
            </div>
            <span style={{ textAlign: "right" }}>
              <Money value={h.value} size={14} weight={650} />
            </span>
            <span style={{ textAlign: "right" }}>
              <Money value={h.invested} size={13.5} weight={550} color="var(--muted)" />
            </span>
            <span className="mf-num" style={{ textAlign: "right", fontSize: 13, fontWeight: 600, color: h.change >= 0 ? "var(--pos)" : "var(--neg)" }}>{pct(h.change)}</span>
            <span className="mf-num" style={{ textAlign: "right", fontSize: 13.5, fontWeight: 700, color: h.rent >= 0 ? "var(--pos)" : "var(--neg)" }}>{pct(h.rent)}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
