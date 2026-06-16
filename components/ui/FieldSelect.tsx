"use client";

import * as Select from "@radix-ui/react-select";
import { Icon } from "@/components/ui/Icon";
import { field, fieldLabel } from "@/lib/ui";

const triggerCls =
  "flex h-11.5 w-full cursor-pointer items-center gap-1.75 rounded-field border border-border bg-surface-2 px-3.5 text-[14.5px] font-medium text-text outline-none transition hover:border-border-strong focus:border-accent focus:bg-surface focus:ring-4 focus:ring-accent-soft data-[state=open]:border-accent data-[state=open]:bg-surface data-[state=open]:ring-4 data-[state=open]:ring-accent-soft";

const contentCls =
  "z-[300] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-field border border-border bg-surface shadow-popover";

const itemCls =
  "flex cursor-pointer select-none items-center px-3.5 py-2.5 text-[14px] font-medium text-text outline-none data-[highlighted]:bg-surface-hover data-[state=checked]:text-accent";

type Option = { value: string; label: string };

interface FieldSelectProps {
  id?: string;
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  emptyLabel?: string;
  required?: boolean;
  hint?: React.ReactNode;
}

export function FieldSelect({ id, label, value, options, onChange, emptyLabel, required, hint }: FieldSelectProps) {
  const allOptions: Option[] = emptyLabel ? [{ value: "", label: emptyLabel }, ...options] : options;

  return (
    <div className={field}>
      <label className={fieldLabel} htmlFor={id}>
        <span>{label}</span>
      </label>
      <Select.Root value={value} onValueChange={onChange} required={required}>
        <Select.Trigger id={id} className={triggerCls}>
          <Select.Value className="flex-1 text-left" />
          <Select.Icon className="ml-auto text-faint">
            <Icon name="chevron" size={13} sw={2} />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content className={contentCls} position="popper" sideOffset={4}>
            <Select.Viewport className="py-1">
              {allOptions.map((option) => (
                <Select.Item key={option.value} value={option.value} className={itemCls}>
                  <Select.ItemText>{option.label}</Select.ItemText>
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
