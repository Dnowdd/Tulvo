"use client";

import * as RadixSelect from "@radix-ui/react-select";
import { Icon, type IconName } from "@/components/ui/Icon";

type SelectOption = string | { value: string; label: string; sublabel?: string };

interface SelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  icon?: IconName;
  label?: string;
  className?: string;
  showSublabel?: boolean;
}

const EMPTY = "__all__";

const normalize = (option: SelectOption) => (typeof option === "string" ? { value: option, label: option } : option);

const contentCls =
  "z-[300] font-ui min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[18px] bg-surface p-1 shadow-popover ring-1 ring-border/70 motion-safe:animate-pop";

const itemCls =
  "flex cursor-pointer select-none flex-col rounded-[12px] px-3 py-2.25 text-[13px] font-medium text-text outline-none data-[highlighted]:bg-surface-2 data-[state=checked]:text-accent-fg";

export function Select({ value, options, onChange, icon, label, className = "", showSublabel = false }: SelectProps) {
  const normalized = options.map(normalize);
  const selected = normalized.find((option) => option.value === value);

  return (
    <RadixSelect.Root value={value || EMPTY} onValueChange={(next) => onChange(next === EMPTY ? "" : next)}>
      <RadixSelect.Trigger
        aria-label={label}
        className={`relative inline-flex h-9.5 min-w-0 cursor-pointer items-center gap-2 rounded-full bg-surface px-3.25 pr-8.5 text-[13px] font-medium text-text ring-1 ring-border transition-colors outline-none hover:bg-surface-hover hover:ring-border focus:border-accent focus:ring-2 focus:ring-accent-soft data-[state=open]:border-border-strong data-[state=open]:bg-surface-hover [&>span:first-of-type]:truncate ${className}`}
      >
        {icon && <Icon name={icon} size={15} />}
        <span className="flex min-w-0 flex-1 flex-col items-start text-left leading-tight [&>span]:max-w-full [&>span]:truncate">
          <RadixSelect.Value />
          {showSublabel && selected?.sublabel && (
            <span className="text-[10px] font-normal text-faint">{selected.sublabel}</span>
          )}
        </span>
        <RadixSelect.Icon className="pointer-events-none absolute right-2.75 rotate-90 text-faint">
          <Icon name="chevron" size={13} sw={2} />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content className={contentCls} position="popper" sideOffset={4}>
          <RadixSelect.Viewport className="max-h-72 py-1">
            {normalized.map((option) => (
              <RadixSelect.Item key={option.value} value={option.value || EMPTY} className={itemCls}>
                <span className="leading-snug">
                  <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
                </span>
                {option.sublabel && <span className="text-[11.5px] font-normal text-faint">{option.sublabel}</span>}
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}
