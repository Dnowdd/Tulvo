interface BarProps {
  pct: number;
  color?: string;
  height?: number;
}

export function Bar({ pct, color = "var(--accent)", height = 7 }: BarProps) {
  return (
    <div className="mf-bar" style={{ height }}>
      <span style={{ width: `${Math.min(100, Math.max(0, pct))}%`, background: color }} />
    </div>
  );
}
