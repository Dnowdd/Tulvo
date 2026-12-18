"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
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
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const addRequested = searchParams.get("add") === "1";

  const closeAdd = () => {
    setAdd(null);
    if (!addRequested) return;
    const rest = new URLSearchParams(searchParams);
    rest.delete("add");
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  return (
    <ShellContext.Provider
      value={{ openAssistant: () => setAssistantOpen(true), openAdd: (options) => setAdd(options ?? {}), data }}
    >
      {children}
      {assistantOpen && <AssistantPanel status={data.ai} onClose={() => setAssistantOpen(false)} />}
      {(add || addRequested) && (
        <TransactionModal
          accounts={data.accounts}
          categories={data.categories}
          cards={data.cards}
          cofrinhos={data.cofrinhos}
          tags={data.tags}
          ai={data.ai.available}
          receiptFile={add?.receipt ?? null}
          scanRequested={Boolean(add?.scan)}
          onClose={closeAdd}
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
