"use client";

import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { money2 } from "@/lib/format";

interface MoneyProps {
  value: number;
  size?: number | string;
  weight?: number;
  color?: string;
  display?: boolean;
  dimOpacity?: number;
  animate?: boolean;
}

export function Money({
  value,
  size = 15,
  weight = 600,
  color = "var(--text)",
  display = false,
  dimOpacity = 0.45,
  animate = display,
}: MoneyProps) {
  const neg = value < 0;
  const absolute = Math.abs(value);
  return (
    <span
      className={`whitespace-nowrap tabular-nums ${display ? "font-display" : "font-ui tracking-[-0.01em]"}`}
      style={{ fontWeight: weight, fontSize: size, color }}
    >
      {neg ? "−" : ""}
      <span
        className="mr-[0.2em]"
        style={{ opacity: dimOpacity, fontWeight: display ? weight : Math.max(500, weight - 100) }}
      >
        R$
      </span>
      {animate ? <AnimatedNumber value={absolute} format={money2} /> : money2(absolute)}
    </span>
  );
}
