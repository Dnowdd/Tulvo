"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { deleteSimulation, saveSimulation } from "@/lib/actions/simulations";
import type { SavedSimulationDTO, SimulationKind } from "@/lib/simulations";

interface SimulationBarProps {
  kind: SimulationKind;
  params: Record<string, number>;
  saved: SavedSimulationDTO[];
  onLoad: (params: Record<string, number>) => void;
}

export function SimulationBar({ kind, params, saved, onLoad }: SimulationBarProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const handleSave = async () => {
    const name = window.prompt("Nome da simulação:")?.trim();
    if (!name) return;
    setPending(true);
    try {
      await saveSimulation(kind, name, params);
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteSimulation(id);
    router.refresh();
  };

  return (
    <div className="mt-5 border-t border-border pt-4">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="text-[11.5px] font-semibold tracking-[0.03em] text-faint uppercase">Simulações salvas</span>
        <button
          className="flex cursor-pointer items-center gap-1.5 rounded-[16px] bg-accent-soft px-2.75 py-1.5 text-[12px] font-semibold text-accent-soft-text transition hover:brightness-[0.97] active:scale-[0.97] disabled:opacity-60"
          onClick={handleSave}
          disabled={pending}
        >
          <Icon name="plus" size={13} sw={2.2} />
          Salvar atual
        </button>
      </div>
      {saved.length === 0 ? (
        <p className="text-[12.5px] text-faint">Salve cenários para comparar depois.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {saved.map((sim) => (
            <span key={sim.id} className="group inline-flex items-center gap-1.5 rounded-[16px] border border-border bg-surface-2 py-1.5 pr-1.5 pl-3 text-[12.5px] font-medium text-text">
              <button className="cursor-pointer hover:text-accent-soft-text" onClick={() => onLoad(sim.params)} title="Carregar simulação">
                {sim.name}
              </button>
              <button className="flex size-4.5 cursor-pointer items-center justify-center rounded-full text-faint transition hover:bg-neg-soft hover:text-neg" onClick={() => handleDelete(sim.id)} title="Excluir">
                <svg width="10" height="10" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M5 5l10 10M15 5L5 15" /></svg>
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
