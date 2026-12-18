import * as RadixSelect from "@radix-ui/react-select";
import { cloneElement, useId, useState, type ComponentPropsWithoutRef, type ReactElement, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { dialogContainer } from "@/components/ui/portal-container";
import { Icon } from "@/components/ui/Icon";
import { emptyIc, field, inputWrap, searchInput } from "@/lib/ui";

const compactField = `${inputWrap} !h-12 min-w-0 !px-3`;
const control = `${searchInput} !text-base h-full min-w-0 disabled:cursor-not-allowed disabled:opacity-60`;

export function ImportField({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return (
    <div className={`${field} min-w-0`}>
      <label htmlFor={id} className="text-base font-semibold text-text">
        {label}
      </label>
      {cloneElement(children, { id })}
    </div>
  );
}

export type ImportOption = { value: string; label: string };

const EMPTY = "__empty__";

export function ImportSelect({
  id,
  value,
  options,
  onValueChange,
  disabled,
  required,
  placeholder,
}: {
  id?: string;
  value: string;
  options: readonly ImportOption[];
  onValueChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const encode = (raw: string) => (raw === "" ? EMPTY : raw);
  return (
    <span ref={setAnchor} className="flex min-w-0">
      <RadixSelect.Root
        value={value === "" && !options.some((option) => option.value === "") ? "" : encode(value)}
        onValueChange={(next) => onValueChange(next === EMPTY ? "" : next)}
        disabled={disabled}
        required={required}
      >
        <RadixSelect.Trigger
          id={id}
          className={`${compactField} relative w-full cursor-pointer gap-2 text-left text-base text-text outline-none hover:border-border-strong focus-visible:border-accent focus-visible:ring-4 focus-visible:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-60 data-[placeholder]:text-faint data-[state=open]:border-accent data-[state=open]:ring-4 data-[state=open]:ring-accent-soft`}
        >
          <span className="min-w-0 flex-1 truncate">
            <RadixSelect.Value placeholder={placeholder} />
          </span>
          <RadixSelect.Icon className="shrink-0 rotate-90 text-faint">
            <Icon name="chevron" size={13} sw={2} />
          </RadixSelect.Icon>
        </RadixSelect.Trigger>
        <RadixSelect.Portal container={dialogContainer(anchor)}>
          <RadixSelect.Content
            position="popper"
            sideOffset={4}
            collisionPadding={12}
            className="z-[300] max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) overflow-hidden rounded-field border border-border bg-surface font-ui shadow-popover motion-safe:animate-pop"
          >
            <RadixSelect.Viewport className="max-h-72 py-1">
              {options.map((option) => (
                <RadixSelect.Item
                  key={option.value}
                  value={encode(option.value)}
                  className="flex cursor-pointer items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-text outline-none select-none data-[highlighted]:bg-surface-hover data-[state=checked]:text-accent-fg"
                >
                  <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
                  <RadixSelect.ItemIndicator className="ml-auto">
                    <Icon name="check" size={14} sw={2.2} />
                  </RadixSelect.ItemIndicator>
                </RadixSelect.Item>
              ))}
            </RadixSelect.Viewport>
          </RadixSelect.Content>
        </RadixSelect.Portal>
      </RadixSelect.Root>
    </span>
  );
}

export function ImportInput({ className = "", ...props }: ComponentPropsWithoutRef<"input">) {
  return (
    <span className={compactField}>
      {props.type === "search" && (
        <span className="text-faint">
          <Icon name="search" size={16} />
        </span>
      )}
      <input {...props} className={`${control} ${className}`} />
    </span>
  );
}

export function ImportError({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-field border border-neg/20 bg-neg-soft px-3.5 py-2.5 text-sm text-neg">
      {children}
    </div>
  );
}

export function ImportFile({
  file,
  onPick,
  disabled,
}: {
  file: File | null;
  onPick: (file: File) => void;
  disabled: boolean;
}) {
  const t = useTranslations("statementImport.file");
  return (
    <label
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const dropped = event.dataTransfer.files[0];
        if (dropped && !disabled) onPick(dropped);
      }}
      className="relative flex min-w-0 cursor-pointer flex-col items-center gap-3 rounded-card border-2 border-dashed border-border-strong bg-surface-2 px-4 py-7 text-center transition focus-within:border-accent focus-within:ring-2 focus-within:ring-accent-soft hover:border-accent hover:bg-surface-hover has-disabled:cursor-not-allowed has-disabled:opacity-60 sm:px-5"
    >
      <input
        type="file"
        aria-label={t("inputLabel")}
        accept=".csv,.ofx,.qfx,text/csv,application/x-ofx,application/vnd.intu.qfx"
        disabled={disabled}
        onChange={(event) => {
          const next = event.currentTarget.files?.[0];
          if (next) onPick(next);
          event.currentTarget.value = "";
        }}
        className="sr-only"
      />
      <span className={`${emptyIc} shrink-0`}>
        <Icon name={file ? "check" : "list"} size={24} />
      </span>
      <span className="flex w-full min-w-0 flex-col items-center gap-1.5">
        <span className="max-w-full text-base font-bold break-all text-text">{file ? file.name : t("choose")}</span>
        <span className="text-sm text-muted">{file ? t("chooseAnother") : t("dropHint")}</span>
      </span>
    </label>
  );
}
