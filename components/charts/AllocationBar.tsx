"use client";

import { motion } from "motion/react";

export function AllocationBar({ parts }: { parts: { id: string; pct: number; color: string }[] }) {
  return (
    <div className="flex h-3 gap-1 overflow-hidden rounded-full">
      {parts.map((p, i) => (
        <motion.div
          key={p.id}
          className="h-full rounded-full"
          style={{ background: p.color }}
          initial={{ width: 0 }}
          animate={{ width: `${p.pct}%` }}
          transition={{ duration: 0.8, delay: 0.2 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}
        />
      ))}
    </div>
  );
}
