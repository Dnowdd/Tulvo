"use client";

import { useState, type ComponentType } from "react";
import { Financiamento } from "@/components/calculators/Financiamento";
import { JurosCompostos } from "@/components/calculators/JurosCompostos";
import { ReservaIdeal } from "@/components/calculators/ReservaIdeal";
import { PageHeader } from "@/components/ui/PageHeader";
import { page } from "@/lib/ui";

const TOOLS: { name: string; Tool: ComponentType }[] = [
  { name: "Juros compostos", Tool: JurosCompostos },
  { name: "Financiamento", Tool: Financiamento },
  { name: "Reserva ideal", Tool: ReservaIdeal },
];

export function CalculadorasView() {
  const [tab, setTab] = useState(TOOLS[0].name);
  const { Tool } = TOOLS.find((t) => t.name === tab) || TOOLS[0];
  return (
    <div className={page}>
      <PageHeader title="Calculadoras" sub="Simuladores e projeções financeiras — teste cenários antes de decidir" />
      <div className="flex gap-0.5 border-b border-border">
        {TOOLS.map(({ name }) => (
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
      <Tool key={tab} />
    </div>
  );
}
