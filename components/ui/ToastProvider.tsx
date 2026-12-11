"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";

interface ToastMessage {
  id: number;
  message: string;
}
const ToastContext = createContext<((message: string) => void) | null>(null);

function Toast({ item, onDismiss }: { item: ToastMessage; onDismiss: (id: number) => void }) {
  const t = useTranslations("shell.toast");
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => onDismiss(item.id), 5000);
    return () => clearTimeout(timer);
  }, [item.id, onDismiss, paused]);

  return (
    <div
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
      className="pointer-events-auto flex items-center gap-3 rounded-full bg-ink py-2.5 pr-3 pl-4 text-sm text-ink-text shadow-popover motion-safe:animate-fade"
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-pos-soft text-pos">
        <Icon name="check" size={16} />
      </span>
      <span className="min-w-0 flex-1 leading-snug">{item.message}</span>
      <button
        type="button"
        aria-label={t("dismiss")}
        onClick={() => onDismiss(item.id)}
        className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full opacity-60 hover:bg-white/10 hover:opacity-100"
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("shell.toast");
  const [items, setItems] = useState<ToastMessage[]>([]);
  const sequence = useRef(0);
  const notify = useCallback((message: string) => {
    const id = ++sequence.current;
    setItems((current) => [...current.slice(-2), { id, message }]);
  }, []);
  const dismiss = useCallback((id: number) => setItems((current) => current.filter((item) => item.id !== id)), []);
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div
        aria-label={t("region")}
        className="pointer-events-none fixed right-4 bottom-4 left-4 z-[400] flex flex-col gap-2 font-ui max-md:bottom-26 sm:left-auto sm:w-90"
      >
        {items.map((item) => (
          <Toast key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error("useToast requires ToastProvider");
  return notify;
}
