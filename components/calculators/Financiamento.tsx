"use client";

import { useState } from "react";
import { NumberField } from "@/components/calculators/NumberField";
import { ResultStat } from "@/components/calculators/ResultStat";
import { SimulationBar } from "@/components/calculators/SimulationBar";
import { CardLabel } from "@/components/ui/CardLabel";
import type { SavedSimulationDTO } from "@/lib/simulations";
import { card, num, statGrid } from "@/lib/ui";

export function Financiamento({ saved }: { saved: SavedSimulationDTO[] }) {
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
    <div className={statGrid}>
      <section className={`${card} col-span-5`}>
        <CardLabel>Parâmetros</CardLabel>
        <div className="flex flex-col gap-5">
          <NumberField
            label="Valor do imóvel"
            value={valor}
            onChange={setValor}
            min={50000}
            max={2000000}
            step={10000}
            prefix="R$ "
          />
          <NumberField
            label="Entrada"
            value={entrada}
            onChange={setEntrada}
            min={0}
            max={valor}
            step={5000}
            prefix="R$ "
          />
          <NumberField
            label="Taxa de juros (a.m.)"
            value={taxa}
            onChange={setTaxa}
            min={0.4}
            max={2}
            step={0.05}
            suffix=" %"
          />
          <NumberField label="Prazo" value={meses} onChange={setMeses} min={12} max={420} step={12} suffix=" meses" />
        </div>
        <SimulationBar
          kind="financiamento"
          params={{ valor, entrada, taxa, meses }}
          saved={saved}
          onLoad={(p) => {
            if (p.valor != null) setValor(p.valor);
            if (p.entrada != null) setEntrada(p.entrada);
            if (p.taxa != null) setTaxa(p.taxa);
            if (p.meses != null) setMeses(p.meses);
          }}
        />
      </section>

      <section className={`${card} col-span-7`}>
        <CardLabel>Resultado · Tabela Price</CardLabel>
        <div className="mb-5">
          <ResultStat label="Parcela mensal" value={pmt} big color="var(--accent-soft-text)" />
        </div>
        <div className="grid grid-cols-2 gap-4.5">
          <ResultStat label="Valor financiado" value={fin} />
          <ResultStat label="Total pago ao final" value={totalPago} />
          <ResultStat label="Total em juros" value={juros} color="var(--neg)" />
          <ResultStat label="Entrada" value={entrada} color="var(--muted)" />
        </div>
        <div className="mt-5 border-t border-border pt-4">
          <div className="mb-2 flex justify-between">
            <span className="text-[12.5px] text-muted">Composição do total pago</span>
            <span className={`${num} text-[12.5px] text-faint`}>{Math.round((juros / totalPago) * 100)}% em juros</span>
          </div>
          <div className="flex h-3 overflow-hidden rounded-md">
            <div title="Principal" className="bg-accent" style={{ width: `${(fin / totalPago) * 100}%` }} />
            <div title="Juros" className="bg-neg opacity-85" style={{ width: `${(juros / totalPago) * 100}%` }} />
          </div>
        </div>
      </section>
    </div>
  );
}
