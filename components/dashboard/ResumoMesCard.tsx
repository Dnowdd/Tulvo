import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Delta } from "@/components/ui/Delta";
import { Money } from "@/components/ui/Money";
import { month } from "@/lib/finance-data";
import { card } from "@/lib/ui";

export function ResumoMesCard() {
  const rows: [string, number, number | null, string, boolean][] = [
    ["Receitas", month.income, ((month.income - month.incomePrev) / month.incomePrev) * 100, "var(--pos)", false],
    ["Despesas", month.expense, ((month.expense - month.expensePrev) / month.expensePrev) * 100, "var(--neg)", true],
    ["Saldo livre", month.free, null, "var(--accent)", false],
  ];
  const max = Math.max(month.income, month.expense, month.free);
  return (
    <section className={`${card} col-span-5`}>
      <CardLabel action="Detalhes" href="/extrato">Resumo do mês</CardLabel>
      <div className="flex flex-1 flex-col justify-center gap-4.5">
        {rows.map(([label, value, delta, color, invert]) => (
          <div key={label}>
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-2.25 text-sm font-medium text-muted">
                <span className="size-2.25 rounded-[3px]" style={{ background: color }} />
                {label}
              </span>
              <span className="inline-flex items-center gap-2">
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
