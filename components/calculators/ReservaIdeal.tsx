"use client";

import { useState } from "react";
import { NumberField } from "@/components/calculators/NumberField";
import { ResultStat } from "@/components/calculators/ResultStat";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Money } from "@/components/ui/Money";
import { cofrinhos } from "@/lib/finance-data";

export function ReservaIdeal() {
  const [gasto, setGasto] = useState(6500);
  const [meses, setMeses] = useState(6);
  const ideal = gasto * meses;
  const atual = cofrinhos.find((c) => /emerg/i.test(c.name))?.balance || 0;
  const pct = Math.min(100, (atual / ideal) * 100);
  const falta = Math.max(0, ideal - atual);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: "var(--gap)" }}>
      <section className="mf-card" style={{ gridColumn: "span 5" }}>
        <CardLabel>Parâmetros</CardLabel>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <NumberField label="Gasto mensal essencial" value={gasto} onChange={setGasto} min={1000} max={30000} step={250} prefix="R$ " />
          <NumberField label="Meses de segurança" value={meses} onChange={setMeses} min={3} max={24} step={1} suffix=" meses" />
        </div>
        <div style={{ marginTop: 18, padding: 14, borderRadius: "var(--radius-sm)", background: "var(--accent-soft)", color: "var(--accent-soft-text)", fontSize: 13, lineHeight: 1.5 }}>
          Recomendação: trabalhadores CLT costumam mirar 6 meses; autônomos, de 9 a 12 meses de gastos essenciais.
        </div>
      </section>

      <section className="mf-card" style={{ gridColumn: "span 7" }}>
        <CardLabel>Sua reserva ideal</CardLabel>
        <div style={{ marginBottom: 20 }}>
          <ResultStat label={`Para cobrir ${meses} meses`} value={ideal} big color="var(--accent-soft-text)" />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>Você já tem {Math.round(pct)}%</span>
          <Money value={atual} size={13.5} weight={650} />
        </div>
        <Bar pct={pct} height={10} />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18, marginTop: 22, paddingTop: 16, borderTop: "1px solid var(--border)" }}>
          <ResultStat label="Já guardado" value={atual} color="var(--pos)" />
          <ResultStat label="Ainda falta" value={falta} color={falta > 0 ? "var(--neg)" : "var(--pos)"} />
        </div>
      </section>
    </div>
  );
}
