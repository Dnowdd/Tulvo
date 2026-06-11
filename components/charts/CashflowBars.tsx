import { fmt0 } from "@/lib/format";
import type { MonthlyFlow } from "@/lib/finance-data";

interface CashflowBarsProps {
  data: MonthlyFlow[];
}

export function CashflowBars({ data }: CashflowBarsProps) {
  const max = Math.max(...data.map((d) => Math.max(d.income, d.expense)));
  const H = 168;
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 0, height: H + 28, marginTop: 8 }}>
      {data.map((d) => (
        <div key={d.m} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 9 }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 5, height: H }}>
            <div
              title={`Receitas ${fmt0(d.income)}`}
              style={{ width: 16, height: `${(d.income / max) * 100}%`, background: "var(--pos)", borderRadius: "5px 5px 0 0", transition: "height .6s cubic-bezier(.3,.8,.3,1)" }}
            />
            <div
              title={`Despesas ${fmt0(d.expense)}`}
              style={{ width: 16, height: `${(d.expense / max) * 100}%`, background: "var(--neg)", opacity: 0.85, borderRadius: "5px 5px 0 0", transition: "height .6s cubic-bezier(.3,.8,.3,1)" }}
            />
          </div>
          <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 500 }}>{d.m}</span>
        </div>
      ))}
    </div>
  );
}
