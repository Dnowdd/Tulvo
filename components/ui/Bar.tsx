"use client";

import { motion } from "motion/react";

interface BarProps {
  pct: number;
  color?: string;
  height?: number;
  hatch?: boolean;
}

export function Bar({ pct, color = "var(--accent)", height = 8, hatch = false }: BarProps) {
  const width = Math.min(100, Math.max(0, pct));
  return (
    <div className={`w-full overflow-hidden rounded-full ${hatch ? "bg-hatch" : "bg-track"}`} style={{ height }}>
      <motion.span
        className="block h-full rounded-full"
        style={{ background: color }}
        initial={{ width: 0 }}
        animate={{ width: `${width}%` }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}
