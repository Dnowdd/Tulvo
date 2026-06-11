import Link from "next/link";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Money } from "@/components/ui/Money";
import { fmt0 } from "@/lib/format";
import { cards } from "@/lib/finance-data";

export function CartoesCard() {
  return (
    <section className="mf-card" style={{ gridColumn: "span 4" }}>
      <CardLabel action="Gerenciar" href="/cartoes">Cartões de crédito</CardLabel>
      <div style={{ display: "flex", flexDirection: "column", gap: 14, flex: 1, justifyContent: "center" }}>
        {cards.map((card, i) => {
          const pct = (card.used / card.limit) * 100;
          return (
            <Link className="mf-cardlet" key={card.name} href="/cartoes">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 11 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
                  <span style={{ width: 30, height: 21, borderRadius: 4, background: i === 0 ? "var(--accent)" : "var(--text)", display: "flex", alignItems: "flex-end", padding: 3 }}>
                    <span style={{ width: 9, height: 7, borderRadius: 2, background: "rgba(255,255,255,0.55)" }} />
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--text)" }}>
                    {card.name} <span style={{ color: "var(--faint)", fontWeight: 500 }}>·· {card.last4}</span>
                  </span>
                </span>
                <span style={{ fontSize: 11.5, color: "var(--faint)" }}>vence {card.due}</span>
              </div>
              <Bar pct={pct} color={pct > 70 ? "var(--neg)" : "var(--accent)"} height={6} />
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 9 }}>
                <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                  Fatura <Money value={card.used} size={12.5} weight={600} />
                </span>
                <span style={{ fontSize: 12.5, color: "var(--faint)" }}>limite {fmt0(card.limit)}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
