"use client";

import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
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
  const t = useTranslations("calculators.view");
  const byKind = (kind: SavedSimulationDTO["kind"]) => simulations.filter((s) => s.kind === kind);
  const tools: { id: SavedSimulationDTO["kind"]; name: string; render: () => ReactNode }[] = [
    { id: "juros", name: t("tabs.juros"), render: () => <JurosCompostos saved={byKind("juros")} /> },
    {
      id: "financiamento",
      name: t("tabs.financiamento"),
      render: () => <Financiamento saved={byKind("financiamento")} />,
    },
    {
      id: "reserva",
      name: t("tabs.reserva"),
      render: () => <ReservaIdeal reserve={emergencyReserve} saved={byKind("reserva")} />,
    },
  ];
  const [tab, setTab] = useState<SavedSimulationDTO["kind"]>(tools[0].id);
  const active = tools.find((tool) => tool.id === tab) || tools[0];
  return (
    <div className={page}>
      <PageHeader title={t("title")} sub={t("subtitle")} />
      <div className="flex">
        <Segmented
          size="md"
          value={tab}
          options={tools.map((tool) => ({ value: tool.id, label: tool.name }))}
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
