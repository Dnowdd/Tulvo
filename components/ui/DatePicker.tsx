"use client";

import * as Popover from "@radix-ui/react-popover";
import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { dialogContainer } from "@/components/ui/portal-container";
import type { Locale } from "@/i18n/config";
import { monthName, todayIso } from "@/lib/dates";

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

const pad = (value: number) => String(value).padStart(2, "0");
const toIso = (year: number, month: number, day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;

function parse(value: string) {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(value);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) - 1, day: match[3] ? Number(match[3]) : 1 };
}

function useCalendarNames() {
  const locale = useLocale() as Locale;
  const longMonth = (month: number) => capitalize(monthName(month, locale, "long"));
  const shortMonth = (month: number) => monthName(month, locale, "short");
  const weekdays = Array.from({ length: 7 }, (_, day) =>
    new Date(Date.UTC(2023, 0, 1 + day)).toLocaleDateString(locale, { weekday: "narrow", timeZone: "UTC" }),
  );
  const fullDate = (year: number, month: number, day: number) =>
    new Date(Date.UTC(year, month, day)).toLocaleDateString(locale, { dateStyle: "long", timeZone: "UTC" });
  return { longMonth, shortMonth, weekdays, fullDate };
}

const variants = {
  field:
    "h-11.5 w-full rounded-field bg-surface-2 ring-1 ring-transparent px-3.5 text-[14.5px] focus-visible:bg-surface focus-visible:ring-accent focus-visible:ring-1 focus-visible:shadow-[0_0_0_4px_var(--accent-soft)] focus-visible:ring-accent-soft data-[state=open]:bg-surface data-[state=open]:ring-accent data-[state=open]:shadow-[0_0_0_4px_var(--accent-soft)]",
  compact:
    "h-10 w-full rounded-field bg-surface-2 ring-1 ring-transparent px-3 text-sm focus-visible:ring-accent data-[state=open]:ring-accent",
  filter:
    "h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-xs focus-visible:bg-surface focus-visible:ring-accent focus-visible:shadow-[0_0_0_4px_var(--accent-soft)] data-[state=open]:border-accent sm:w-40",
};

const triggerBase =
  "group inline-flex min-w-0 cursor-pointer items-center gap-2 text-left font-medium text-text outline-none transition hover:ring-border disabled:cursor-not-allowed disabled:opacity-60";

const contentCls =
  "z-[300] w-[284px] font-ui rounded-[22px] bg-surface p-3 shadow-popover ring-1 ring-border/70 outline-none motion-safe:animate-pop";

const navBtn =
  "flex size-8 cursor-pointer items-center justify-center rounded-field text-muted transition hover:bg-surface-hover hover:text-text disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent";

interface BaseProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  variant?: keyof typeof variants;
  clearable?: boolean;
}

function HiddenRequired({ value, onInvalid }: { value: string; onInvalid: () => void }) {
  return (
    <input
      aria-hidden="true"
      tabIndex={-1}
      required
      value={value}
      onChange={() => {}}
      onInvalid={(event) => {
        event.preventDefault();
        onInvalid();
      }}
      className="pointer-events-none absolute inset-0 opacity-0"
    />
  );
}

function Trigger({
  id,
  label,
  placeholder,
  disabled,
  ariaLabel,
  variant,
  triggerRef,
}: {
  id?: string;
  label: string | null;
  placeholder: string;
  disabled?: boolean;
  ariaLabel?: string;
  variant: keyof typeof variants;
  triggerRef: React.Ref<HTMLButtonElement>;
}) {
  return (
    <Popover.Trigger
      ref={triggerRef}
      id={id}
      type="button"
      disabled={disabled}
      aria-label={ariaLabel ? `${ariaLabel}${label ? `: ${label}` : ""}` : undefined}
      className={`${triggerBase} ${variants[variant]}`}
    >
      <span className="text-faint transition-colors group-data-[state=open]:text-accent-fg">
        <Icon name="calendar" size={variant === "filter" ? 14 : 16} />
      </span>
      <span className={`min-w-0 flex-1 truncate ${label ? "" : "text-faint"}`}>{label ?? placeholder}</span>
      <span className="shrink-0 rotate-90 text-faint">
        <Icon name="chevron" size={12} sw={2} />
      </span>
    </Popover.Trigger>
  );
}

export function DatePicker({
  id,
  value,
  onChange,
  required,
  disabled,
  placeholder,
  ariaLabel,
  variant = "field",
  clearable,
  min,
  max,
}: BaseProps & { min?: string; max?: string }) {
  const t = useTranslations("shell.datePicker");
  const { longMonth, shortMonth, weekdays, fullDate } = useCalendarNames();
  const today = todayIso();
  const selected = parse(value);
  const initial = selected ?? parse(today)!;
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ year: initial.year, month: initial.month });
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const container = dialogContainer(anchor);

  const label = selected ? `${pad(selected.day)} ${shortMonth(selected.month)} ${selected.year}` : null;

  const openChange = (next: boolean) => {
    if (next) {
      const base = parse(value) ?? parse(today)!;
      setView({ year: base.year, month: base.month });
    }
    setOpen(next);
  };

  const shift = (delta: number) =>
    setView(({ year, month }) => {
      const date = new Date(Date.UTC(year, month + delta, 1));
      return { year: date.getUTCFullYear(), month: date.getUTCMonth() };
    });

  const firstWeekday = new Date(Date.UTC(view.year, view.month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(view.year, view.month + 1, 0)).getUTCDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];

  const outOfRange = (iso: string) => Boolean((min && iso < min) || (max && iso > max));

  const pick = (iso: string) => {
    onChange(iso);
    setOpen(false);
  };

  const onGridKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    const current = (event.target as HTMLElement).dataset.day;
    if (!current) return;
    const base = parse(current)!;
    const next = new Date(Date.UTC(base.year, base.month, base.day + step));
    const iso = toIso(next.getUTCFullYear(), next.getUTCMonth(), next.getUTCDate());
    const focus = () => grid.current?.querySelector<HTMLButtonElement>(`[data-day="${iso}"]`)?.focus();
    if (next.getUTCMonth() === view.month && next.getUTCFullYear() === view.year) return focus();
    setView({ year: next.getUTCFullYear(), month: next.getUTCMonth() });
    requestAnimationFrame(focus);
  };

  const focusDay = selected && selected.year === view.year && selected.month === view.month ? value : null;
  const todayParts = parse(today)!;
  const todayInView = todayParts.year === view.year && todayParts.month === view.month;

  return (
    <Popover.Root modal open={open} onOpenChange={openChange}>
      <span ref={setAnchor} className="relative flex min-w-0">
        <Trigger
          id={id}
          label={label}
          placeholder={placeholder ?? t("chooseDate")}
          disabled={disabled}
          ariaLabel={ariaLabel}
          variant={variant}
          triggerRef={trigger}
        />
        {required && <HiddenRequired value={value} onInvalid={() => trigger.current?.focus()} />}
      </span>
      <Popover.Portal container={container}>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className={contentCls}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            grid.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus();
          }}
        >
          <div className="mb-2 flex items-center justify-between">
            <button type="button" className={navBtn} onClick={() => shift(-1)} aria-label={t("previousMonth")}>
              <span className="rotate-180">
                <Icon name="chevron" size={14} sw={2} />
              </span>
            </button>
            <span className="text-sm font-bold text-text" aria-live="polite">
              {longMonth(view.month)} {view.year}
            </span>
            <button type="button" className={navBtn} onClick={() => shift(1)} aria-label={t("nextMonth")}>
              <Icon name="chevron" size={14} sw={2} />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 pb-1" aria-hidden="true">
            {weekdays.map((day, index) => (
              <span key={index} className="flex h-7 items-center justify-center text-[11px] font-bold text-faint">
                {day}
              </span>
            ))}
          </div>
          <div ref={grid} role="grid" className="grid grid-cols-7 gap-0.5" onKeyDown={onGridKey}>
            {cells.map((day, index) => {
              if (day === null) return <span key={`blank-${index}`} />;
              const iso = toIso(view.year, view.month, day);
              const isSelected = iso === value;
              const isToday = iso === today;
              const blocked = outOfRange(iso);
              const tabbable = iso === (focusDay ?? (todayInView ? today : toIso(view.year, view.month, 1)));
              return (
                <button
                  key={iso}
                  type="button"
                  data-day={iso}
                  disabled={blocked}
                  tabIndex={tabbable ? 0 : -1}
                  aria-pressed={isSelected}
                  aria-label={fullDate(view.year, view.month, day)}
                  onClick={() => pick(iso)}
                  className={`relative flex h-9 cursor-pointer items-center justify-center rounded-field text-[13px] font-semibold tabular-nums transition outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-30 ${
                    isSelected
                      ? "bg-accent text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.18)]"
                      : "text-text hover:bg-surface-hover"
                  }`}
                >
                  {day}
                  {isToday && !isSelected && (
                    <span className="absolute bottom-1 size-1 rounded-full bg-accent" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2.5">
            {clearable && value ? (
              <button
                type="button"
                className="cursor-pointer rounded-field px-2.5 py-1.5 text-[12.5px] font-semibold text-muted transition hover:bg-surface-hover hover:text-text"
                onClick={() => pick("")}
              >
                {t("clear")}
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              disabled={outOfRange(today)}
              className="cursor-pointer rounded-field px-2.5 py-1.5 text-[12.5px] font-semibold text-accent-soft-text transition hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-40"
              onClick={() => pick(today)}
            >
              {t("today")}
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function MonthPicker({
  id,
  value,
  onChange,
  disabled,
  placeholder,
  ariaLabel,
  variant = "filter",
  clearable,
}: BaseProps) {
  const t = useTranslations("shell.datePicker");
  const { longMonth, shortMonth } = useCalendarNames();
  const current = parse(todayIso())!;
  const selected = parse(value);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(selected?.year ?? current.year);
  const trigger = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const container = dialogContainer(anchor);

  const label = selected ? `${longMonth(selected.month)} ${selected.year}` : null;

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <Popover.Root
      modal
      open={open}
      onOpenChange={(next) => {
        if (next) setYear(parse(value)?.year ?? current.year);
        setOpen(next);
      }}
    >
      <span ref={setAnchor} className="relative flex min-w-0">
        <Trigger
          id={id}
          label={label}
          placeholder={placeholder ?? t("chooseMonth")}
          disabled={disabled}
          ariaLabel={ariaLabel}
          variant={variant}
          triggerRef={trigger}
        />
      </span>
      <Popover.Portal container={container}>
        <Popover.Content align="start" sideOffset={6} collisionPadding={12} className={`${contentCls} !w-[252px]`}>
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              className={navBtn}
              onClick={() => setYear((y) => y - 1)}
              aria-label={t("previousYear")}
            >
              <span className="rotate-180">
                <Icon name="chevron" size={14} sw={2} />
              </span>
            </button>
            <span className="text-sm font-bold text-text tabular-nums" aria-live="polite">
              {year}
            </span>
            <button type="button" className={navBtn} onClick={() => setYear((y) => y + 1)} aria-label={t("nextYear")}>
              <Icon name="chevron" size={14} sw={2} />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {Array.from({ length: 12 }, (_, month) => {
              const iso = `${year}-${pad(month + 1)}`;
              const isSelected = iso === value;
              const isCurrent = year === current.year && month === current.month;
              return (
                <button
                  key={iso}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${longMonth(month)} ${year}`}
                  onClick={() => pick(iso)}
                  className={`relative h-10 cursor-pointer rounded-field text-[13px] font-semibold capitalize transition outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    isSelected ? "bg-accent text-accent-text" : "text-text hover:bg-surface-hover"
                  }`}
                >
                  {shortMonth(month)}
                  {isCurrent && !isSelected && (
                    <span className="absolute bottom-1.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-accent" />
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2.5">
            {clearable && value ? (
              <button
                type="button"
                className="cursor-pointer rounded-field px-2.5 py-1.5 text-[12.5px] font-semibold text-muted transition hover:bg-surface-hover hover:text-text"
                onClick={() => pick("")}
              >
                {t("allPeriod")}
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              className="cursor-pointer rounded-field px-2.5 py-1.5 text-[12.5px] font-semibold text-accent-soft-text transition hover:bg-accent-soft"
              onClick={() => pick(`${current.year}-${pad(current.month + 1)}`)}
            >
              {t("thisMonth")}
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
