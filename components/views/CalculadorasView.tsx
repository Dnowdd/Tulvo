"use client";

import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Financiamento } from "@/components/calculators/Financiamento";
import { JurosCompostos } from "@/components/calculators/JurosCompostos";
import { ReservaIdeal } from "@/components/calculators/ReservaIdeal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Segmented } from "@/components/ui/Segmented";
import type { SavedSimulationDTO } from "@/lib/simulations";
import { page } from "@/lib/ui";

interface CalculadorasViewProps {
  emergencyReserve: number;
  simulations: SavedSimulationDTO[];
}

export function CalculadorasView({ emergencyReserve, simulations }: CalculadorasViewProps) {
  const byKind = (kind: SavedSimulationDTO["kind"]) => simulations.filter((s) => s.kind === kind);
  const tools: { name: string; render: () => ReactNode }[] = [
    { name: "Juros compostos", render: () => <JurosCompostos saved={byKind("juros")} /> },
    { name: "Financiamento", render: () => <Financiamento saved={byKind("financiamento")} /> },
    { name: "Reserva ideal", render: () => <ReservaIdeal reserve={emergencyReserve} saved={byKind("reserva")} /> },
  ];
  const [tab, setTab] = useState(tools[0].name);
  const active = tools.find((t) => t.name === tab) || tools[0];
  return (
    <div className={page}>
      <PageHeader title="Calculadoras" sub="Simule cenários antes de decidir" />
      <div className="flex">
        <Segmented
          size="md"
          value={tab}
          options={tools.map((t) => ({ value: t.name, label: t.name }))}
          onChange={setTab}
        />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        >
          {active.render()}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
