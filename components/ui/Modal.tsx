"use client";

import { useEffect, useEffectEvent, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { motion, useDragControls } from "motion/react";
import { Icon } from "@/components/ui/Icon";
import { iconBtn } from "@/lib/ui";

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
  const t = useTranslations("shell.modal");
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [leaving, setLeaving] = useState(false);
  const [sheet, setSheet] = useState(false);
  const dragControls = useDragControls();
  const requestClose = () => {
    if (!busy) setLeaving(true);
  };
  const close = useEffectEvent(requestClose);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 639px)");
    const update = () => setSheet(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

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

  const hidden = sheet ? { y: "100%" } : { opacity: 0, scale: 0.94, y: 16 };

  return createPortal(
    <motion.div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 font-ui text-text backdrop-blur-[3px] sm:items-center sm:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: leaving ? 0 : 1 }}
      transition={{ duration: 0.2 }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <motion.div
        ref={panelRef}
        className={`relative flex max-h-[92dvh] w-full min-w-0 flex-col gap-0 overflow-y-auto overscroll-contain rounded-t-[28px] bg-surface px-5 pt-3 pb-[max(20px,env(safe-area-inset-bottom))] shadow-popover outline-none sm:max-h-[calc(100dvh-48px)] sm:rounded-[28px] sm:p-7 ${wide ? "sm:max-w-140" : "sm:max-w-110"}`}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={ariaDescribedBy ?? (description ? descriptionId : undefined)}
        aria-busy={busy}
        tabIndex={-1}
        initial={hidden}
        animate={leaving ? hidden : { opacity: 1, scale: 1, y: 0 }}
        transition={
          leaving ? { duration: 0.2, ease: [0.4, 0, 1, 1] } : { type: "spring", stiffness: 420, damping: 36, mass: 0.9 }
        }
        onAnimationComplete={() => {
          if (leaving) onClose();
        }}
        drag={sheet ? "y" : false}
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 110 || info.velocity.y > 600) requestClose();
        }}
      >
        <div
          className="-mx-5 mb-2 flex cursor-grab touch-none justify-center pt-1 pb-2 active:cursor-grabbing sm:hidden"
          onPointerDown={(event) => dragControls.start(event)}
          aria-hidden="true"
        >
          <span className="h-1.5 w-11 rounded-full bg-border-strong" />
        </div>
        <div className="mb-6 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[21px] font-semibold tracking-[-0.03em] text-text">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="mt-1.5 text-[13.5px] leading-relaxed text-muted">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            className={`${iconBtn} size-9 shrink-0 disabled:cursor-wait disabled:opacity-50`}
            onClick={requestClose}
            disabled={busy}
            aria-label={t("close")}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
        {children}
      </motion.div>
    </motion.div>,
    document.body,
  );
}
