import type { ReactNode } from "react";

interface StatProps {
  label: string;
  children: ReactNode;
  foot?: string;
  span?: number;
}

export function Stat({ label, children, foot, span = 3 }: StatProps) {
  return (
    <div className="mf-stat" style={{ gridColumn: `span ${span}` }}>
      <span className="mf-label">{label}</span>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>{children}</div>
      {foot && <div style={{ fontSize: 12.5, color: "var(--faint)" }}>{foot}</div>}
    </div>
  );
}
