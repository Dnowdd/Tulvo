"use client";

import * as Select from "@radix-ui/react-select";
import { Icon } from "@/components/ui/Icon";
import { field, fieldLabel } from "@/lib/ui";

const EMPTY = "__none__";

const triggerCls =
  "flex min-h-11.5 w-full cursor-pointer items-center gap-1.75 rounded-field border border-border bg-surface-2 px-3.5 py-2.5 text-[14.5px] font-medium text-text outline-none transition hover:border-border-strong focus:border-accent focus:bg-surface focus:ring-4 focus:ring-accent-soft data-[state=open]:border-accent data-[state=open]:bg-surface data-[state=open]:ring-4 data-[state=open]:ring-accent-soft";

const contentCls =
  "z-[300] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-field border border-border bg-surface shadow-popover";

const itemCls =
  "flex cursor-pointer select-none flex-col px-3.5 py-2.5 outline-none data-[highlighted]:bg-surface-hover data-[state=checked]:text-accent";

export type SelectOption = { value: string; label: string; sublabel?: string };

interface FieldSelectProps {
  id?: string;
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  emptyLabel?: string;
  required?: boolean;
  hint?: React.ReactNode;
}

export function FieldSelect({ id, label, value, options, onChange, emptyLabel, required, hint }: FieldSelectProps) {
  const allOptions: SelectOption[] = emptyLabel
    ? [{ value: EMPTY, label: emptyLabel }, ...options]
    : options;

  const internalValue = value === "" && emptyLabel ? EMPTY : value;
  const selected = allOptions.find((o) => o.value === internalValue);

  const handleChange = (v: string) => onChange(v === EMPTY ? "" : v);

  return (
    <div className={field}>
      <label className={fieldLabel} htmlFor={id}>
        <span>{label}</span>
      </label>
      <Select.Root value={internalValue} onValueChange={handleChange} required={required}>
        <Select.Trigger id={id} className={triggerCls}>
          <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left [&>span]:max-w-full [&>span]:truncate">
            <Select.Value />
            {selected?.sublabel && (
              <span className="text-[11.5px] font-normal text-faint">{selected.sublabel}</span>
            )}
          </div>
          <Select.Icon className="ml-auto shrink-0 rotate-90 text-faint">
            <Icon name="chevron" size={13} sw={2} />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content className={contentCls} position="popper" sideOffset={4}>
            <Select.Viewport className="max-h-72 py-1">
              {allOptions.map((option) => (
                <Select.Item key={option.value} value={option.value} className={itemCls}>
                  <span className="text-[14px] font-medium leading-snug">
                    <Select.ItemText>{option.label}</Select.ItemText>
                  </span>
                  {option.sublabel && (
                    <span className="text-[11.5px] text-faint">{option.sublabel}</span>
                  )}
                </Select.Item>
              ))}
            </Select.Viewport>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
      {hint}
    </div>
  );
}
