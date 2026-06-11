import Link from "next/link";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Money } from "@/components/ui/Money";
import { fmt0 } from "@/lib/format";
import { goals } from "@/lib/finance-data";

export function MetasCard() {
  return (
    <section className="mf-card" style={{ gridColumn: "span 7" }}>
      <CardLabel action="Nova meta" href="/metas">Metas &amp; cofrinhos</CardLabel>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16, flex: 1 }}>
        {goals.map((goal) => {
          const pct = (goal.current / goal.target) * 100;
          return (
            <Link className="mf-cardlet" key={goal.name} href="/metas" style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <span style={{ fontSize: 10.5, fontWeight: 600, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--accent-soft-text)", background: "var(--accent-soft)", padding: "3px 8px", borderRadius: 6 }}>{goal.tag}</span>
                <span className="mf-num" style={{ fontSize: 13, fontWeight: 700, color: "var(--text)" }}>{Math.round(pct)}%</span>
              </div>
              <div style={{ fontSize: 14.5, fontWeight: 600, color: "var(--text)", marginBottom: 14, lineHeight: 1.25 }}>{goal.name}</div>
              <div style={{ flex: 1 }} />
              <Bar pct={pct} />
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10 }}>
                <Money value={goal.current} size={13} weight={650} />
                <span className="mf-num" style={{ fontSize: 12.5, color: "var(--faint)" }}>de {fmt0(goal.target)}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
