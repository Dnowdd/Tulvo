import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Delta } from "@/components/ui/Delta";
import { Money } from "@/components/ui/Money";
import { month } from "@/lib/finance-data";

export function ResumoMesCard() {
  const rows: [string, number, number | null, string, boolean][] = [
    ["Receitas", month.income, ((month.income - month.incomePrev) / month.incomePrev) * 100, "var(--pos)", false],
    ["Despesas", month.expense, ((month.expense - month.expensePrev) / month.expensePrev) * 100, "var(--neg)", true],
    ["Saldo livre", month.free, null, "var(--accent)", false],
  ];
  const max = Math.max(month.income, month.expense, month.free);
  return (
    <section className="mf-card" style={{ gridColumn: "span 5" }}>
      <CardLabel action="Detalhes" href="/extrato">Resumo do mês</CardLabel>
      <div style={{ display: "flex", flexDirection: "column", gap: 18, flex: 1, justifyContent: "center" }}>
        {rows.map(([label, value, delta, color, invert]) => (
          <div key={label}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 9, fontSize: 14, color: "var(--muted)", fontWeight: 500 }}>
                <span style={{ width: 9, height: 9, borderRadius: 3, background: color }} />
                {label}
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <Money value={value} size={16} weight={650} />
                {delta != null && <Delta pct={delta} soft={false} invertColor={invert} />}
              </span>
            </div>
            <Bar pct={(value / max) * 100} color={color} />
          </div>
        ))}
      </div>
    </section>
  );
}
