"use client";

import { Icon, type IconName } from "@/components/ui/Icon";

type SelectOption = string | { value: string; label: string };

interface SelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  icon?: IconName;
}

const normalize = (option: SelectOption) =>
  typeof option === "string" ? { value: option, label: option } : option;

export function Select({ value, options, onChange, icon }: SelectProps) {
  const normalized = options.map(normalize);
  const current = normalized.find((option) => option.value === value);
  return (
    <label className="relative inline-flex h-9.5 cursor-pointer items-center gap-2 rounded-field border border-border bg-surface pr-8.5 pl-3.25 text-[13px] font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-hover">
      {icon && <Icon name={icon} size={15} />}
      <span className="whitespace-nowrap">{current?.label ?? value}</span>
      <span className="pointer-events-none absolute right-2.75 text-faint">
        <Icon name="chevron" size={13} sw={2} />
      </span>
      <select className="absolute inset-0 size-full cursor-pointer opacity-0" value={value} onChange={(e) => onChange(e.target.value)}>
        {normalized.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
