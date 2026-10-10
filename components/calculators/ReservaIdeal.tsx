"use client";

import { useState } from "react";
import Link from "next/link";
import { NumberField } from "@/components/calculators/NumberField";
import { ResultStat } from "@/components/calculators/ResultStat";
import { SimulationBar } from "@/components/calculators/SimulationBar";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Money } from "@/components/ui/Money";
import type { SavedSimulationDTO } from "@/lib/simulations";
import { card, statGrid } from "@/lib/ui";

interface ReservaIdealProps {
  reserve: number;
  saved: SavedSimulationDTO[];
}

export function ReservaIdeal({ reserve, saved }: ReservaIdealProps) {
  const [gasto, setGasto] = useState(6500);
  const [meses, setMeses] = useState(6);
  const ideal = gasto * meses;
  const atual = reserve;
  const pct = ideal > 0 ? Math.min(100, (atual / ideal) * 100) : 0;
  const falta = Math.max(0, ideal - atual);

  return (
    <div className={statGrid}>
      <section className={`${card} col-span-5`}>
        <CardLabel>Parâmetros</CardLabel>
        <div className="flex flex-col gap-5">
          <NumberField
            label="Gasto mensal essencial"
            value={gasto}
            onChange={setGasto}
            min={1000}
            max={30000}
            step={250}
            prefix="R$ "
          />
          <NumberField
            label="Meses de segurança"
            value={meses}
            onChange={setMeses}
            min={3}
            max={24}
            step={1}
            suffix=" meses"
          />
        </div>
        <div className="mt-4.5 rounded-field bg-accent-soft p-3.5 text-[13px] leading-normal text-accent-soft-text">
          Recomendação: trabalhadores CLT costumam mirar 6 meses; autônomos, de 9 a 12 meses de gastos essenciais.
        </div>
        <SimulationBar
          kind="reserva"
          params={{ gasto, meses }}
          saved={saved}
          onLoad={(p) => {
            if (p.gasto != null) setGasto(p.gasto);
            if (p.meses != null) setMeses(p.meses);
          }}
        />
      </section>

      <section className={`${card} col-span-7`}>
        <CardLabel>Sua reserva ideal</CardLabel>
        <div className="mb-5">
          <ResultStat label={`Para cobrir ${meses} meses`} value={ideal} big color="var(--accent-soft-text)" />
        </div>
        <div className="mb-2 flex justify-between">
          <span className="text-[13px] text-muted">Você já tem {Math.round(pct)}%</span>
          <Money value={atual} size={13.5} weight={650} />
        </div>
        <Bar pct={pct} height={10} />
        <div className="mt-5.5 grid grid-cols-2 gap-4.5 border-t border-border pt-4">
          <ResultStat label="Já guardado" value={atual} color="var(--pos)" />
          <ResultStat label="Ainda falta" value={falta} color={falta > 0 ? "var(--neg)" : "var(--pos)"} />
        </div>
        {atual === 0 && (
          <p className="mt-4 text-[12.5px] text-faint">
            Crie um cofrinho com &ldquo;emergência&rdquo; ou &ldquo;reserva&rdquo; no nome em{" "}
            <Link className="font-semibold text-accent-soft-text hover:underline" href="/cofrinhos">
              Cofrinhos
            </Link>{" "}
            para acompanhar seu progresso aqui.
          </p>
        )}
      </section>
    </div>
  );
}
