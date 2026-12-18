import type { InputHTMLAttributes } from "react";

type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { boxClassName?: string };

export function Checkbox({ className = "", boxClassName = "", ...props }: CheckboxProps) {
  return (
    <span className={`relative inline-flex size-4.5 shrink-0 ${boxClassName}`}>
      <input
        type="checkbox"
        className={`peer size-4.5 cursor-pointer appearance-none rounded-[6px] border-[1.5px] border-border-strong bg-surface transition-colors checked:border-accent checked:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-50 ${className}`}
        {...props}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="pointer-events-none absolute inset-0 m-auto hidden size-3 text-accent-text peer-checked:block"
      >
        <path
          d="M3.5 8.5l3 3 6-7"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
