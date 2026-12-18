"use client";

import type { ReactNode } from "react";
import { field, fieldLabel, inputWrap } from "@/lib/ui";

export const accountInput =
  "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

export const dangerBtn =
  "inline-flex h-10 w-fit cursor-pointer items-center gap-1.75 rounded-[22px] border border-neg/30 bg-surface px-4 text-[13.5px] font-semibold text-neg transition hover:bg-neg-soft active:scale-[0.97] disabled:cursor-default disabled:opacity-55";

export const dangerSolidBtn =
  "inline-flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-neg px-4.5 text-[13.5px] font-semibold text-white transition hover:brightness-[1.07] active:scale-[0.97] disabled:cursor-default disabled:opacity-50";

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg">
      {children}
    </div>
  );
}

export function Spinner() {
  return <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />;
}

export function StatusPill({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.75 text-[12px] font-semibold ${
        on ? "bg-pos-soft text-pos" : "bg-surface-2 text-muted"
      }`}
    >
      <span className={`size-1.5 rounded-full ${on ? "bg-pos" : "bg-faint"}`} />
      {children}
    </span>
  );
}

export function TextField({
  id,
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
  inputMode,
  placeholder,
  maxLength,
  autoFocus,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "password";
  autoComplete?: string;
  inputMode?: "numeric" | "text";
  placeholder?: string;
  maxLength?: number;
  autoFocus?: boolean;
}) {
  return (
    <div className={field}>
      <label className={fieldLabel} htmlFor={id}>
        {label}
      </label>
      <div className={inputWrap}>
        <input
          id={id}
          type={type}
          className={accountInput}
          value={value}
          autoComplete={autoComplete}
          inputMode={inputMode}
          placeholder={placeholder}
          maxLength={maxLength}
          data-autofocus={autoFocus || undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}
