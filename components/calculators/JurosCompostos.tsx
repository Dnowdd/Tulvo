"use client";

import { useState } from "react";
import { NumberField } from "@/components/calculators/NumberField";
import { ResultStat } from "@/components/calculators/ResultStat";
import { CardLabel } from "@/components/ui/CardLabel";
import { smoothPath } from "@/lib/svg";

export function JurosCompostos() {
  const [inicial, setInicial] = useState(5000);
  const [mensal, setMensal] = useState(800);
  const [taxa, setTaxa] = useState(10.75);
  const [anos, setAnos] = useState(10);

  const mr = Math.pow(1 + taxa / 100, 1 / 12) - 1;
  const series: number[] = [];
  for (let y = 0; y <= anos; y++) {
    const n = y * 12;
    const fv = inicial * Math.pow(1 + mr, n) + (mr > 0 ? mensal * ((Math.pow(1 + mr, n) - 1) / mr) : mensal * n);
    series.push(fv);
  }
  const investedSeries = series.map((_, y) => inicial + mensal * y * 12);
  const total = series[series.length - 1];
  const invested = inicial + mensal * anos * 12;
  const juros = total - invested;

  const W = 560;
  const H = 180;
  const pad = 6;
  const max = Math.max(...series);
  const range = max || 1;
  const X = (i: number) => pad + (i / anos) * (W - 2 * pad);
  const Y = (v: number) => H - pad - (v / range) * (H - 2 * pad);
  const tot = smoothPath(series.map((v, i) => [X(i), Y(v)]));
  const inv = smoothPath(investedSeries.map((v, i) => [X(i), Y(v)]));
  const area = `${tot} L ${X(anos)} ${H} L ${X(0)} ${H} Z`;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
      <section className="mf-card" style={{ gridColumn: "span 5" }}>
        <CardLabel>Parâmetros</CardLabel>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <NumberField label="Valor inicial" value={inicial} onChange={setInicial} min={0} max={200000} step={500} prefix="R$ " />
          <NumberField label="Aporte mensal" value={mensal} onChange={setMensal} min={0} max={10000} step={50} prefix="R$ " />
          <NumberField label="Taxa de juros (a.a.)" value={taxa} onChange={setTaxa} min={0} max={30} step={0.25} suffix=" %" />
          <NumberField label="Período" value={anos} onChange={setAnos} min={1} max={40} step={1} suffix=" anos" />
        </div>
      </section>

      <section className="mf-card" style={{ gridColumn: "span 7" }}>
        <CardLabel>Projeção</CardLabel>
        <div style={{ marginBottom: 18 }}>
          <ResultStat label={`Valor acumulado em ${anos} anos`} value={total} big color="var(--accent-soft-text)" />
        </div>
        <div style={{ position: "relative", marginBottom: 16 }}>
          <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ display: "block", overflow: "visible" }}>
            <defs>
              <linearGradient id="jc-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.2" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={area} fill="url(#jc-grad)" />
            <path d={inv} fill="none" stroke="var(--faint)" strokeWidth="2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
            <path d={tot} fill="none" stroke="var(--accent)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div style={{ display: "flex", gap: 18, marginTop: 12 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "var(--muted)" }}>
              <span style={{ width: 14, height: 3, borderRadius: 2, background: "var(--accent)" }} />
              Com juros
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "var(--muted)" }}>
              <span style={{ width: 14, height: 0, borderTop: "2px dashed var(--faint)" }} />
              Só aportes
            </span>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, paddingTop: 16, borderTop: "1px solid var(--border)" }}>
          <ResultStat label="Total investido" value={invested} color="var(--text)" />
          <ResultStat label="Juros ganhos" value={juros} color="var(--pos)" />
        </div>
      </section>
    </div>
  );
}
