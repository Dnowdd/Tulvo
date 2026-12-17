"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { AssistantPanel } from "@/components/ai/AssistantPanel";
import { TransactionModal } from "@/components/extrato/TransactionModal";
import type { ShellData } from "@/components/layout/AppShell";

interface ShellContextValue {
  openAssistant: () => void;
  openAdd: () => void;
  data: ShellData;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function ShellProvider({ data, children }: { data: ShellData; children: ReactNode }) {
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  return (
    <ShellContext.Provider
      value={{ openAssistant: () => setAssistantOpen(true), openAdd: () => setAddOpen(true), data }}
    >
      {children}
      {assistantOpen && <AssistantPanel status={data.ai} onClose={() => setAssistantOpen(false)} />}
      {addOpen && (
        <TransactionModal
          accounts={data.accounts}
          categories={data.categories}
          cards={data.cards}
          cofrinhos={data.cofrinhos}
          tags={data.tags}
          ai={data.ai.available}
          onClose={() => setAddOpen(false)}
        />
      )}
    </ShellContext.Provider>
  );
}

export function useShell() {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used within ShellProvider");
  return ctx;
}
