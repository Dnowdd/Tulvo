import { CardLabel } from "@/components/ui/CardLabel";
import { Money } from "@/components/ui/Money";
import { categories } from "@/lib/finance-data";

export function DistribuicaoCard() {
  const total = categories.reduce((s, c) => s + c.value, 0);
  const size = 130;
  const thickness = 15;
  const r = (size - thickness) / 2;
  const circ = 2 * Math.PI * r;
  const gap = circ * 0.012;
  const segments: { len: number; offset: number }[] = [];
  let acc = 0;
  for (const c of categories) {
    const len = (c.value / total) * circ;
    segments.push({ len, offset: acc });
    acc += len;
  }
  return (
    <section className="mf-card" style={{ gridColumn: "span 4" }}>
      <CardLabel action="Categorias" href="/relatorios">Gastos por categoria</CardLabel>
      <div style={{ display: "flex", alignItems: "center", gap: 18, flex: 1 }}>
        <div style={{ position: "relative", flexShrink: 0 }}>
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
                  stroke={`var(--donut-${i})`}
                  strokeWidth={thickness}
                  strokeDasharray={`${Math.max(0, s.len - gap)} ${circ - Math.max(0, s.len - gap)}`}
                  strokeDashoffset={-s.offset}
                />
              ))}
            </g>
          </svg>
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
            <span style={{ fontSize: 11, color: "var(--faint)" }}>Gasto</span>
            <Money value={total} size={15} weight={700} />
          </div>
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8.5, minWidth: 0 }}>
          {categories.map((c, i) => (
            <div key={c.name} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 9, height: 9, borderRadius: 3, background: `var(--donut-${i})`, flexShrink: 0 }} />
              <span style={{ fontSize: 12.5, color: "var(--muted)", flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.name}</span>
              <span className="mf-num" style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text)" }}>{Math.round((c.value / total) * 100)}%</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
