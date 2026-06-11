import type { PortfolioClass } from "@/lib/finance-data";

interface ClassDonutProps {
  classes: PortfolioClass[];
  total: number;
  size?: number;
  thickness?: number;
}

export function ClassDonut({ classes, total, size = 150, thickness = 17 }: ClassDonutProps) {
  const r = (size - thickness) / 2;
  const circ = 2 * Math.PI * r;
  const gap = circ * 0.012;
  const segments: { donut: number; len: number; offset: number }[] = [];
  let acc = 0;
  for (const c of classes) {
    const len = (c.value / total) * circ;
    segments.push({ donut: c.donut, len, offset: acc });
    acc += len;
  }
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ display: "block" }}>
      <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={thickness} />
        {segments.map((s, i) => (
          <circle
            key={i}
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={`var(--donut-${s.donut})`}
            strokeWidth={thickness}
            strokeDasharray={`${Math.max(0, s.len - gap)} ${circ - Math.max(0, s.len - gap)}`}
            strokeDashoffset={-s.offset}
          />
        ))}
      </g>
    </svg>
  );
}
