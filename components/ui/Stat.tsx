"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";

interface StatProps {
  label: string;
  children: ReactNode;
  foot?: string;
  span?: number;
}

const spans: Record<number, string> = {
  3: "col-span-6 lg:col-span-3",
  4: "col-span-6 last:col-span-12 sm:col-span-4 sm:last:col-span-4",
  6: "col-span-12 sm:col-span-6",
  12: "col-span-12",
};

export function Stat({ label, children, foot, span = 3 }: StatProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -3 }}
      transition={{ type: "spring", stiffness: 380, damping: 30 }}
      className={`flex min-w-0 flex-col rounded-card bg-surface p-4 shadow-card ring-1 ring-border/60 transition-colors duration-400 md:p-5 ${spans[span] ?? spans[3]}`}
    >
      <span className="text-[13px] font-medium text-muted md:text-[13.5px]">{label}</span>
      <div className="mt-2.5 flex flex-wrap items-baseline gap-2 max-md:[&>span:first-child]:text-[22px]!">
        {children}
      </div>
      {foot && <div className="mt-auto pt-3 text-[12px] leading-snug text-faint">{foot}</div>}
    </motion.div>
  );
}
