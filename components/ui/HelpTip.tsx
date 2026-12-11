"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/Icon";

interface HelpTipProps {
  label: string;
  children: ReactNode;
}

const WIDTH = 248;

export function HelpTip({ label, children }: HelpTipProps) {
  const tipId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  const show = () => {
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.min(Math.max(8, rect.left + rect.width / 2 - WIDTH / 2), window.innerWidth - WIDTH - 8);
    setPosition({ top: rect.bottom + 8, left });
  };
  const hide = () => setPosition(null);

  useEffect(() => {
    if (!position) return;
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [position]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && position) {
      event.preventDefault();
      hide();
    }
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-describedby={position ? tipId : undefined}
        className="inline-flex size-4 cursor-help items-center justify-center rounded-full text-faint transition hover:text-text focus-visible:text-text focus-visible:outline-2 focus-visible:outline-accent"
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onClick={() => (position ? hide() : show())}
        onKeyDown={onKeyDown}
      >
        <Icon name="help" size={14} />
      </button>
      {position &&
        createPortal(
          <div
            id={tipId}
            role="tooltip"
            style={{ top: position.top, left: position.left, width: WIDTH }}
            className="pointer-events-none fixed z-[360] rounded-[14px] bg-surface px-3 py-2.5 font-ui text-xs leading-relaxed font-normal text-muted shadow-popover ring-1 ring-border/70 motion-safe:animate-fade"
          >
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}
