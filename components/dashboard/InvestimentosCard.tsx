import { CardLabel } from "@/components/ui/CardLabel";
import { Delta } from "@/components/ui/Delta";
import { Money } from "@/components/ui/Money";
import { pct } from "@/lib/format";
import { investmentsOverview } from "@/lib/finance-data";

export function InvestimentosCard() {
  const inv = investmentsOverview;
  return (
    <section className="mf-card" style={{ gridColumn: "span 5" }}>
      <CardLabel action="Carteira" href="/investimentos">Investimentos</CardLabel>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 12, marginBottom: 14 }}>
        <Money value={inv.total} size={28} weight={700} display dimOpacity={0.45} />
        <span style={{ paddingBottom: 4 }}>
          <Delta pct={inv.deltaPct} />
        </span>
      </div>
      <div style={{ display: "flex", height: 8, borderRadius: 5, overflow: "hidden", marginBottom: 16, gap: 2 }}>
        {inv.holdings.map((h, i) => (
          <div key={i} style={{ width: `${(h.value / inv.total) * 100}%`, background: `var(--donut-${i})` }} />
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
        {inv.holdings.map((h, i) => (
          <div className="mf-row" key={h.name}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: `var(--donut-${i})`, flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--text)" }}>{h.name}</div>
              <div style={{ fontSize: 11.5, color: "var(--faint)" }}>{h.type}</div>
            </div>
            <Money value={h.value} size={13.5} weight={600} />
            <span className="mf-num" style={{ width: 58, textAlign: "right", fontSize: 12.5, fontWeight: 600, color: h.change >= 0 ? "var(--pos)" : "var(--neg)" }}>{pct(h.change)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
