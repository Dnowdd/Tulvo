"use client";

import { useEffect, useEffectEvent, useId, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/Icon";
import { card, iconBtn } from "@/lib/ui";

interface ModalProps {
  title: string;
  description?: string;
  ariaDescribedBy?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  busy?: boolean;
  role?: "dialog" | "alertdialog";
}

const modalStack: HTMLElement[] = [];
let previousOverflow = "";
const subscribe = () => () => {};

export function Modal({
  title,
  description,
  ariaDescribedBy,
  onClose,
  children,
  wide = false,
  busy = false,
  role = "dialog",
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const close = useEffectEvent(() => {
    if (!busy) onClose();
  });

  useEffect(() => {
    const panel = panelRef.current;
    if (!mounted || !panel) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (modalStack.length === 0) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    modalStack.push(panel);
    const focusable = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
        ),
      ).filter((el) => el.getClientRects().length > 0);
    (panel.querySelector<HTMLElement>("[data-autofocus]") ?? focusable()[0] ?? panel).focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (modalStack.at(-1) !== panel || event.defaultPrevented) return;
      if (event.key === "Escape") {
        if (document.querySelector("[data-searchable-select-popover]")) return;
        event.preventDefault();
        close();
      }
      if (event.key === "Tab") {
        if (document.querySelector("[data-radix-popper-content-wrapper], [data-searchable-select-popover]")) return;
        const elements = focusable();
        const first = elements[0];
        const last = elements.at(-1);
        if (!first) {
          event.preventDefault();
          panel.focus();
        } else if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const wasTop = modalStack.at(-1) === panel;
      modalStack.splice(modalStack.indexOf(panel), 1);
      if (modalStack.length === 0) document.body.style.overflow = previousOverflow;
      if (wasTop && previousFocus?.isConnected) previousFocus.focus();
    };
  }, [mounted]);

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 font-ui text-text backdrop-blur-sm sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`${card} max-h-[calc(100dvh-32px)] w-full ${wide ? "max-w-140" : "max-w-110"} gap-0 overflow-y-auto shadow-popover outline-none motion-safe:animate-fade`}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={ariaDescribedBy ?? (description ? descriptionId : undefined)}
        aria-busy={busy}
        tabIndex={-1}
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-xl font-bold tracking-[-0.025em] text-text">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="mt-1.5 text-[13px] leading-relaxed text-muted">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            className={`${iconBtn} size-8.5 shrink-0 disabled:cursor-wait disabled:opacity-50`}
            onClick={onClose}
            disabled={busy}
            aria-label="Fechar diálogo"
          >
            <Icon name="close" size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
