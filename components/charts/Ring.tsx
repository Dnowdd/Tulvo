interface RingProps {
  pct: number;
  size?: number;
  thickness?: number;
  color?: string;
}

export function Ring({ pct, size = 56, thickness = 6, color = "var(--accent)" }: RingProps) {
  const r = (size - thickness) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="block">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={thickness} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={thickness}
        strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * circ} ${circ}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        className="transition-[stroke-dasharray] duration-700 ease-[cubic-bezier(0.3,0.8,0.3,1)]"
      />
    </svg>
  );
}
