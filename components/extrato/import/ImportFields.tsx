import { cloneElement, useId, type ComponentPropsWithoutRef, type ReactElement, type ReactNode } from "react";
import { useTheme } from "@/components/theme/ThemeProvider";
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

export function ImportSelect({ className = "", style, ...props }: ComponentPropsWithoutRef<"select">) {
  const { mode } = useTheme();
  return (
    <span className={`${compactField} relative hover:border-border-strong`}>
      <select
        {...props}
        style={{ colorScheme: mode, ...style }}
        className={`${control} cursor-pointer appearance-none truncate pr-4 ${className}`}
      />
      <span className="pointer-events-none absolute right-2.75 rotate-90 text-faint">
        <Icon name="chevron" size={13} sw={2} />
      </span>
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
        aria-label="Arquivo CSV do extrato"
        accept=".csv,text/csv"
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
        <span className="max-w-full text-base font-bold break-all text-text">
          {file ? file.name : "Escolher arquivo CSV"}
        </span>
        <span className="text-sm text-muted">
          {file ? "Selecionar outro arquivo" : "Clique aqui ou arraste seu extrato (.csv, até 512 KB)"}
        </span>
      </span>
    </label>
  );
}
