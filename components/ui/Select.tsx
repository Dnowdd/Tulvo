"use client";

import { Icon, type IconName } from "@/components/ui/Icon";

interface SelectProps {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  icon?: IconName;
}

export function Select({ value, options, onChange, icon }: SelectProps) {
  return (
    <label className="relative inline-flex h-9.5 cursor-pointer items-center gap-2 rounded-field border border-border bg-surface pr-8.5 pl-3.25 text-[13px] font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-hover">
      {icon && <Icon name={icon} size={15} />}
      <span className="whitespace-nowrap">{value}</span>
      <span className="pointer-events-none absolute right-2.75 text-faint">
        <Icon name="chevron" size={13} sw={2} />
      </span>
      <select className="absolute inset-0 size-full cursor-pointer opacity-0" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}
