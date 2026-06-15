"use client";

import { useState, type ReactNode } from "react";
import { Financiamento } from "@/components/calculators/Financiamento";
import { JurosCompostos } from "@/components/calculators/JurosCompostos";
import { ReservaIdeal } from "@/components/calculators/ReservaIdeal";
import { PageHeader } from "@/components/ui/PageHeader";
import { page } from "@/lib/ui";

interface CalculadorasViewProps {
  emergencyReserve: number;
}

export function CalculadorasView({ emergencyReserve }: CalculadorasViewProps) {
  const tools: { name: string; render: () => ReactNode }[] = [
    { name: "Juros compostos", render: () => <JurosCompostos /> },
    { name: "Financiamento", render: () => <Financiamento /> },
    { name: "Reserva ideal", render: () => <ReservaIdeal reserve={emergencyReserve} /> },
  ];
  const [tab, setTab] = useState(tools[0].name);
  const active = tools.find((t) => t.name === tab) || tools[0];
  return (
    <div className={page}>
      <PageHeader title="Calculadoras" sub="Simuladores e projeções financeiras — teste cenários antes de decidir" />
      <div className="flex gap-0.5 border-b border-border">
        {tools.map(({ name }) => (
          <button
            key={name}
            className={`-mb-px cursor-pointer border-b-2 px-3.75 py-2.5 text-[13.5px] font-semibold transition-colors ${
              tab === name ? "border-accent text-accent-soft-text" : "border-transparent text-muted hover:text-text"
            }`}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div key={tab}>{active.render()}</div>
    </div>
  );
}
