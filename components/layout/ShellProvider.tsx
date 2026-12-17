"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { AssistantPanel } from "@/components/ai/AssistantPanel";
import { TransactionModal } from "@/components/extrato/TransactionModal";
import type { ShellData } from "@/components/layout/AppShell";

interface AddOptions {
  receipt?: File;
  scan?: boolean;
}

interface ShellContextValue {
  openAssistant: () => void;
  openAdd: (options?: AddOptions) => void;
  data: ShellData;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function ShellProvider({ data, children }: { data: ShellData; children: ReactNode }) {
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [add, setAdd] = useState<AddOptions | null>(null);

  return (
    <ShellContext.Provider
      value={{ openAssistant: () => setAssistantOpen(true), openAdd: (options) => setAdd(options ?? {}), data }}
    >
      {children}
      {assistantOpen && <AssistantPanel status={data.ai} onClose={() => setAssistantOpen(false)} />}
      {add && (
        <TransactionModal
          accounts={data.accounts}
          categories={data.categories}
          cards={data.cards}
          cofrinhos={data.cofrinhos}
          tags={data.tags}
          ai={data.ai.available}
          receiptFile={add.receipt ?? null}
          scanRequested={Boolean(add.scan)}
          onClose={() => setAdd(null)}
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
