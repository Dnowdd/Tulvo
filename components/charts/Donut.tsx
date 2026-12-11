"use client";

import { motion } from "motion/react";

interface DonutProps {
  values: number[];
  size?: number;
  thickness?: number;
  children?: React.ReactNode;
}

export function Donut({ values, size = 140, thickness = 16, children }: DonutProps) {
  const total = values.reduce((s, v) => s + v, 0) || 1;
  const r = (size - thickness) / 2;
  const circ = 2 * Math.PI * r;
  const gap = values.length > 1 ? circ * 0.018 : 0;
  const lengths = values.map((v) => (v / total) * circ);
  const segments = lengths.map((len, i) => ({
    len: Math.max(0, len - gap),
    offset: lengths.slice(0, i).reduce((s, l) => s + l, 0),
  }));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="block -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={thickness} />
        {segments.map((s, i) => (
          <motion.circle
            key={i}
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={`var(--donut-${i})`}
            strokeWidth={thickness}
            strokeLinecap="round"
            strokeDashoffset={-s.offset}
            initial={{ strokeDasharray: `0 ${circ}` }}
            animate={{ strokeDasharray: `${s.len} ${circ - s.len}` }}
            transition={{ duration: 0.8, delay: 0.25 + i * 0.09, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}
