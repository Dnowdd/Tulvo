"use client";

import { useState } from "react";
import { NumberField } from "@/components/calculators/NumberField";
import { ResultStat } from "@/components/calculators/ResultStat";
import { CardLabel } from "@/components/ui/CardLabel";

export function Financiamento() {
  const [valor, setValor] = useState(350000);
  const [entrada, setEntrada] = useState(70000);
  const [taxa, setTaxa] = useState(0.95);
  const [meses, setMeses] = useState(360);

  const fin = Math.max(0, valor - entrada);
  const i = taxa / 100;
  const pmt = i > 0 ? (fin * i) / (1 - Math.pow(1 + i, -meses)) : fin / meses;
  const totalPago = pmt * meses;
  const juros = totalPago - fin;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
      <section className="mf-card" style={{ gridColumn: "span 5" }}>
        <CardLabel>Parâmetros</CardLabel>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <NumberField label="Valor do imóvel" value={valor} onChange={setValor} min={50000} max={2000000} step={10000} prefix="R$ " />
          <NumberField label="Entrada" value={entrada} onChange={setEntrada} min={0} max={valor} step={5000} prefix="R$ " />
          <NumberField label="Taxa de juros (a.m.)" value={taxa} onChange={setTaxa} min={0.4} max={2} step={0.05} suffix=" %" />
          <NumberField label="Prazo" value={meses} onChange={setMeses} min={12} max={420} step={12} suffix=" meses" />
        </div>
      </section>

      <section className="mf-card" style={{ gridColumn: "span 7" }}>
        <CardLabel>Resultado · Tabela Price</CardLabel>
        <div style={{ marginBottom: 20 }}>
          <ResultStat label="Parcela mensal" value={pmt} big color="var(--accent-soft-text)" />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
          <ResultStat label="Valor financiado" value={fin} />
          <ResultStat label="Total pago ao final" value={totalPago} />
          <ResultStat label="Total em juros" value={juros} color="var(--neg)" />
          <ResultStat label="Entrada" value={entrada} color="var(--muted)" />
        </div>
        <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--border)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
            <span style={{ fontSize: 12.5, color: "var(--muted)" }}>Composição do total pago</span>
            <span className="mf-num" style={{ fontSize: 12.5, color: "var(--faint)" }}>{Math.round((juros / totalPago) * 100)}% em juros</span>
          </div>
          <div style={{ display: "flex", height: 12, borderRadius: 6, overflow: "hidden" }}>
            <div title="Principal" style={{ width: `${(fin / totalPago) * 100}%`, background: "var(--accent)" }} />
            <div title="Juros" style={{ width: `${(juros / totalPago) * 100}%`, background: "var(--neg)", opacity: 0.85 }} />
          </div>
        </div>
      </section>
    </div>
  );
}
