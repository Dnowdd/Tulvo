interface BarProps {
  pct: number;
  color?: string;
  height?: number;
}

export function Bar({ pct, color = "var(--accent)", height = 7 }: BarProps) {
  return (
    <div className="w-full overflow-hidden rounded-[5px] bg-track" style={{ height }}>
      <span
        className="block h-full rounded-[5px] transition-[width] duration-600 ease-[cubic-bezier(0.3,0.8,0.3,1)]"
        style={{ width: `${Math.min(100, Math.max(0, pct))}%`, background: color }}
      />
    </div>
  );
}
