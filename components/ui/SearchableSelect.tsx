"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/Icon";
import { hueColor } from "@/lib/colors";
import { field, fieldLabel } from "@/lib/ui";

export interface SearchableOption {
  value: string;
  label: string;
  sublabel?: string;
  hue?: number;
}

interface SearchableSelectProps {
  id?: string;
  label: string;
  value: string;
  options: SearchableOption[];
  onChange: (value: string) => void;
  emptyLabel?: string;
  required?: boolean;
  disabled?: boolean;
}

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

export function SearchableSelect({ id, label, value, options, onChange, emptyLabel, required, disabled }: SearchableSelectProps) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const listId = `${triggerId}-options`;
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number }>({ top: 0, left: 0, width: 0, maxHeight: 280 });
  const allOptions = emptyLabel ? [{ value: "", label: emptyLabel }, ...options] : options;
  const selected = allOptions.find((option) => option.value === value);
  const filtered = allOptions.filter((option) => normalize(`${option.label} ${option.sublabel ?? ""}`).includes(normalize(query.trim())));
  const active = Math.min(activeIndex, filtered.length - 1);

  const measure = () => {
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect) return;
    const viewport = window.visualViewport;
    const height = viewport?.height ?? window.innerHeight;
    const offset = viewport?.offsetTop ?? 0;
    const below = height + offset - rect.bottom - 12;
    const above = rect.top - offset - 12;
    const atBottom = below >= 200 || below >= above;
    const maxHeight = Math.max(100, Math.min(300, atBottom ? below : above));
    const width = Math.min(Math.max(rect.width, 220), window.innerWidth - 24);
    setPosition({ ...(atBottom ? { top: rect.bottom + 5 } : { bottom: window.innerHeight - rect.top + 5 }), left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)), width, maxHeight });
  };

  const show = () => {
    if (disabled || trigger.current?.matches(":disabled")) return;
    measure();
    setQuery("");
    setActiveIndex(Math.max(0, allOptions.findIndex((option) => option.value === value)));
    setOpen(true);
  };

  const close = (restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  };

  const choose = (option: SearchableOption) => {
    onChange(option.value);
    close();
  };

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!popup.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setOpen(false);
    };
    const reposition = (event: Event) => {
      if (!(event.target instanceof Node) || !popup.current?.contains(event.target)) measure();
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    window.visualViewport?.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      window.visualViewport?.removeEventListener("resize", reposition);
    };
  }, [open]);

  useEffect(() => {
    if (open && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, listId, open]);

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex(Math.max(0, Math.min(filtered.length - 1, active + (event.key === "ArrowDown" ? 1 : -1))));
    } else if ((event.key === "Home" || event.key === "End") && event.ctrlKey) {
      event.preventDefault();
      setActiveIndex(event.key === "Home" ? 0 : Math.max(0, filtered.length - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (filtered[active]) choose(filtered[active]);
    } else if (event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      const container = trigger.current?.closest('[role="dialog"]') ?? document.body;
      const controls = Array.from(container.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled):not([type="hidden"]), a[href], [tabindex="0"]')).filter((element) => element.getClientRects().length && !popup.current?.contains(element));
      const index = controls.indexOf(trigger.current!);
      close();
      controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
    }
  };

  return (
    <div className={field}>
      <label className={fieldLabel} htmlFor={triggerId}>{label}</label>
      <button ref={trigger} id={triggerId} type="button" disabled={disabled} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? `${triggerId}-popup` : undefined} onClick={() => open ? close() : show()} onKeyDown={(event) => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); show(); } }} className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-field border border-border bg-surface-2 px-3 py-2 text-left text-[13px] text-text outline-none transition hover:border-border-strong focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent-soft disabled:cursor-default disabled:opacity-60">
        {selected?.hue != null && <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: hueColor(selected.hue) }} />}
        <span className="min-w-0 flex-1"><span className="block truncate">{selected?.label ?? "Selecione…"}</span>{selected?.sublabel && <span className="block truncate text-[11px] text-faint">{selected.sublabel}</span>}</span>
        <span className="rotate-90 text-faint"><Icon name="chevron" size={13} /></span>
      </button>
      {required && <select aria-hidden="true" tabIndex={-1} required disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)} onInvalid={(event) => { event.preventDefault(); trigger.current?.focus(); }} className="sr-only"><option value="">Selecione…</option>{options.filter((option) => option.value).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>}
      {open && createPortal(
        <div ref={popup} id={`${triggerId}-popup`} data-searchable-select-popover role="dialog" aria-label={`Selecionar ${label.toLowerCase()}`} style={position} className="fixed z-[350] flex flex-col overflow-hidden rounded-xl border border-border bg-surface font-ui text-text shadow-popover">
          <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2.5 text-faint">
            <Icon name="search" size={15} />
            <input autoFocus role="combobox" aria-label={`Pesquisar ${label.toLowerCase()}`} aria-expanded="true" aria-controls={listId} aria-autocomplete="list" aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined} value={query} onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }} onKeyDown={onSearchKey} placeholder="Pesquisar…" className="min-w-0 flex-1 bg-transparent text-sm text-text outline-none placeholder:text-faint" />
          </div>
          <div id={listId} role="listbox" aria-label={label} className="min-h-0 overflow-y-auto p-1">
            {filtered.map((option, index) => <div key={option.value} id={`${listId}-${index}`} role="option" aria-selected={value === option.value} onMouseMove={() => setActiveIndex(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)} className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm ${active === index ? "bg-surface-hover" : ""}`}>
              {option.hue != null && <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: hueColor(option.hue) }} />}
              <span className="min-w-0 flex-1"><span className="block truncate">{option.label}</span>{option.sublabel && <span className="block truncate text-[11px] text-faint">{option.sublabel}</span>}</span>
              {value === option.value && <span className="text-accent"><Icon name="check" size={15} /></span>}
            </div>)}
            {!filtered.length && <p role="status" className="px-3 py-6 text-center text-xs text-muted">Nenhum resultado para “{query}”.</p>}
          </div>
        </div>, document.body,
      )}
    </div>
  );
}
