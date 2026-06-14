"use client";

import { useEffect, type ReactNode } from "react";
import { card, iconBtn } from "@/lib/ui";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function Modal({ title, onClose, children }: ModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`${card} max-h-[calc(100vh-48px)] w-full max-w-110 gap-0 overflow-y-auto shadow-popover motion-safe:animate-fade`} role="dialog" aria-modal="true">
        <div className="mb-4.5 flex items-center justify-between">
          <h2 className="text-[17px] font-bold tracking-[-0.015em] text-text">{title}</h2>
          <button className={`${iconBtn} size-8.5`} onClick={onClose} title="Fechar">
            <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
