"use client";

import { useState, type ComponentType } from "react";
import { Financiamento } from "@/components/calculators/Financiamento";
import { JurosCompostos } from "@/components/calculators/JurosCompostos";
import { ReservaIdeal } from "@/components/calculators/ReservaIdeal";
import { PageHeader } from "@/components/ui/PageHeader";

const TOOLS: { name: string; Tool: ComponentType }[] = [
  { name: "Juros compostos", Tool: JurosCompostos },
  { name: "Financiamento", Tool: Financiamento },
  { name: "Reserva ideal", Tool: ReservaIdeal },
];

export function CalculadorasView() {
  const [tab, setTab] = useState(TOOLS[0].name);
  const { Tool } = TOOLS.find((t) => t.name === tab) || TOOLS[0];
  return (
    <div className="mf-page mf-fade">
      <PageHeader title="Calculadoras" sub="Simuladores e projeções financeiras — teste cenários antes de decidir" />
      <div className="mf-tabs">
        {TOOLS.map(({ name }) => (
          <button key={name} className={`mf-tab${tab === name ? " on" : ""}`} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
      </div>
      <Tool key={tab} />
    </div>
  );
}
