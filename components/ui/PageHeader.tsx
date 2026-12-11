import type { ReactNode } from "react";
import { Reveal } from "@/components/motion/Reveal";

interface PageHeaderProps {
  title: string;
  sub?: string;
  children?: ReactNode;
}

export function PageHeader({ title, sub, children }: PageHeaderProps) {
  return (
    <Reveal className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3 px-0.5 pt-2 pb-1">
      <div className="min-w-0">
        <h1 className="font-display text-[28px] leading-tight font-semibold text-text md:text-[34px]">{title}</h1>
        {sub && <div className="mt-1 text-[14px] text-muted">{sub}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </Reveal>
  );
}
