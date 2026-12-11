import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  sub?: string;
  children?: ReactNode;
}

export function PageHeader({ title, sub, children }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-5 px-0.5 pt-1 pb-0.5">
      <div className="min-w-0">
        <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] text-text">{title}</h1>
        {sub && <div className="mt-1.25 text-sm text-muted">{sub}</div>}
      </div>
      {children && <div className="flex items-center gap-2.5">{children}</div>}
    </div>
  );
}
