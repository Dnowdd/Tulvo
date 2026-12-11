"use client";

import { useId } from "react";
import { motion } from "motion/react";

interface SegmentedProps<T extends string> {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  size?: "sm" | "md";
  tone?: "default" | "onAccent";
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "sm",
  tone = "default",
}: SegmentedProps<T>) {
  const id = useId();
  return (
    <div className={`flex gap-0.5 rounded-full p-1 ${tone === "onAccent" ? "bg-black/15" : "bg-surface-2"}`}>
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            className={`relative cursor-pointer rounded-full font-semibold transition-colors ${
              size === "md" ? "px-4 py-2 text-[13.5px]" : "px-3.5 py-1.5 text-[12.5px]"
            } ${active ? (tone === "onAccent" ? "text-accent-strong" : "text-text") : tone === "onAccent" ? "text-white/75 hover:text-white" : "text-muted hover:text-text"}`}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
          >
            {active && (
              <motion.span
                layoutId={`segmented-${id}`}
                className={`absolute inset-0 rounded-full ${tone === "onAccent" ? "bg-white" : "bg-surface"} shadow-[0_1px_3px_rgba(16,18,30,0.12),0_4px_10px_-4px_rgba(16,18,30,0.12)]`}
                transition={{ type: "spring", stiffness: 500, damping: 36 }}
              />
            )}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
