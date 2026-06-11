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
    <label className="mf-select">
      {icon && <Icon name={icon} size={15} />}
      <span style={{ whiteSpace: "nowrap" }}>{value}</span>
      <Icon name="chevron" size={13} sw={2} />
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}
