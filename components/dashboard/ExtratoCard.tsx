import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { categoryDot } from "@/lib/colors";
import { recentTransactions } from "@/lib/finance-data";

const HEADERS = ["Descrição", "Categoria", "Conta", "Data", "Valor"];

export function ExtratoCard() {
  return (
    <section className="mf-card" style={{ gridColumn: "span 12" }}>
      <CardLabel action="Ver extrato completo" href="/extrato">Extrato recente</CardLabel>
      <div className="mf-tx" style={{ padding: "0 8px 10px", borderBottom: "1px solid var(--border)" }}>
        {HEADERS.map((header, i) => (
          <span key={header} style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--faint)", textAlign: i === 4 ? "right" : "left" }}>{header}</span>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 2 }}>
        {recentTransactions.map((tx, idx) => (
          <div className="mf-tx mf-tx-row" key={idx}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
              <span className="mf-txico" style={{ color: tx.kind === "in" ? "var(--pos)" : tx.kind === "move" ? "var(--accent)" : "var(--muted)" }}>
                <Icon name={tx.kind === "in" ? "arrow" : tx.kind === "move" ? "trend" : "card"} size={15} />
              </span>
              <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{tx.desc}</span>
            </div>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 8, height: 8, borderRadius: 3, background: categoryDot[tx.cat] || "var(--faint)" }} />
              <span style={{ fontSize: 13, color: "var(--muted)" }}>{tx.cat}</span>
            </span>
            <span style={{ fontSize: 13, color: "var(--muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{tx.acct}</span>
            <span className="mf-num" style={{ fontSize: 13, color: "var(--faint)" }}>{tx.date}</span>
            <span style={{ textAlign: "right" }}>
              <Money value={tx.amount} size={14} weight={650} color={tx.kind === "in" ? "var(--pos)" : "var(--text)"} />
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
