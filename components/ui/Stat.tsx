import type { ReactNode } from "react";
import { label as labelCls } from "@/lib/ui";

interface StatProps {
  label: string;
  children: ReactNode;
  foot?: string;
  span?: number;
}

const spans: Record<number, string> = {
  3: "col-span-12 md:col-span-6 lg:col-span-3",
  4: "col-span-12 md:col-span-4",
  6: "col-span-12 sm:col-span-6",
  12: "col-span-12",
};

export function Stat({ label, children, foot, span = 3 }: StatProps) {
  return (
    <div
      className={`flex min-w-0 items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3.5 shadow-card transition-colors duration-400 md:flex-col md:items-stretch md:justify-start md:gap-2.25 md:px-5 md:py-4.5 ${spans[span] ?? spans[3]}`}
    >
      <span className={`${labelCls} max-md:whitespace-normal`}>{label}</span>
      <div className="flex flex-wrap items-baseline justify-end gap-2.5 md:justify-start max-md:[&>span:first-child]:text-[20px]!">
        {children}
      </div>
      {foot && <div className="text-[12.5px] text-faint max-md:hidden">{foot}</div>}
    </div>
  );
}
