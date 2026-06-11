import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  sub?: string;
  children?: ReactNode;
}

export function PageHeader({ title, sub, children }: PageHeaderProps) {
  return (
    <div className="mf-page-head">
      <div style={{ minWidth: 0 }}>
        <h1 className="mf-h1">{title}</h1>
        {sub && <div className="mf-sub">{sub}</div>}
      </div>
      {children && <div className="mf-head-actions">{children}</div>}
    </div>
  );
}
