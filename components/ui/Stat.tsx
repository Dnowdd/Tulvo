import type { ReactNode } from "react";
import { label as labelCls } from "@/lib/ui";

interface StatProps {
  label: string;
  children: ReactNode;
  foot?: string;
  span?: number;
}

export function Stat({ label, children, foot, span = 3 }: StatProps) {
  return (
    <div
      className="flex min-w-0 flex-col gap-2.25 rounded-card border border-border bg-surface px-5 py-4.5 shadow-card transition-colors duration-400"
      style={{ gridColumn: `span ${span}` }}
    >
      <span className={labelCls}>{label}</span>
      <div className="flex flex-wrap items-baseline gap-2.5">{children}</div>
      {foot && <div className="text-[12.5px] text-faint">{foot}</div>}
    </div>
  );
}
