"use client";

interface SegmentedProps<T extends string> {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}

export function Segmented<T extends string>({ value, options, onChange }: SegmentedProps<T>) {
  return (
    <div className="flex gap-1 rounded-[22px] border border-border bg-surface-2 p-0.75">
      {options.map((option) => (
        <button
          key={option.value}
          className={`cursor-pointer rounded-2xl px-3.25 py-1.25 text-[12.5px] font-semibold transition-colors ${
            value === option.value ? "bg-accent text-accent-text" : "bg-transparent text-muted hover:text-text"
          }`}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
