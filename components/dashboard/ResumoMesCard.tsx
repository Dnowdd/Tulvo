import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Delta } from "@/components/ui/Delta";
import { Money } from "@/components/ui/Money";
import type { MonthSummary } from "@/lib/dashboard";
import { card } from "@/lib/ui";

interface ResumoMesCardProps {
  month: MonthSummary;
}

export function ResumoMesCard({ month }: ResumoMesCardProps) {
  const rows: [string, number, number | null, string, boolean][] = [
    ["Receitas", month.income, month.incomeDeltaPct, "var(--pos)", false],
    ["Despesas", month.expense, month.expenseDeltaPct, "var(--neg)", true],
    ["Saldo livre", month.free, null, "var(--accent)", false],
  ];
  const max = Math.max(month.income, month.expense, Math.abs(month.free), 1);
  const savedPct = month.income > 0 ? Math.round((month.free / month.income) * 100) : null;
  return (
    <section className={`${card} col-span-12 lg:col-span-5`}>
      <CardLabel action="Detalhes" href="/extrato">
        Resumo do mês
      </CardLabel>
      {savedPct != null && (
        <p className="mb-5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <span
            className={`font-display text-[40px] leading-none font-bold tracking-[-0.03em] ${savedPct >= 0 ? "text-text" : "text-neg"}`}
          >
            {Math.abs(savedPct)}%
          </span>
          <span className="text-sm text-muted">
            {savedPct >= 0 ? "da renda ficou com você este mês" : "de gastos acima da renda este mês"}
          </span>
        </p>
      )}
      <div className="mt-auto flex flex-col gap-4.5">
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
            <Bar pct={(Math.abs(value) / max) * 100} color={color} />
          </div>
        ))}
      </div>
    </section>
  );
}
