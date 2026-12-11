import Link from "next/link";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { DebtsSummary } from "@/lib/debts";
import { card, emptyIc, row } from "@/lib/ui";

interface DividasCardProps {
  debts: DebtsSummary;
}

export function DividasCard({ debts }: DividasCardProps) {
  const header = (
    <CardLabel action="Dívidas" href="/dividas" icon={<Icon name="debt" size={15} />}>
      Dívidas
    </CardLabel>
  );

  if (debts.count === 0) {
    return (
      <section className={`${card} h-full`}>
        {header}
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
          <div className={emptyIc}>
            <Icon name="debt" size={22} sw={1.8} />
          </div>
          <span className="text-[14.5px] font-semibold text-text">Nada a receber ou pagar</span>
          <Link className="text-[13px] font-semibold text-accent-soft-text hover:underline" href="/dividas">
            Registrar dívida
          </Link>
        </div>
      </section>
    );
  }

  const stats: [string, number, string][] = [
    ["A receber", debts.toReceive, "var(--pos)"],
    ["A pagar", debts.toPay, "var(--neg)"],
  ];

  return (
    <section className={`${card} h-full`}>
      {header}
      <div className="grid grid-cols-2 gap-2">
        {stats.map(([title, value, color]) => (
          <div key={title} className="rounded-[18px] bg-surface-2 px-3.5 py-3">
            <div className="mb-1 flex items-center gap-1.5 text-[12.5px] text-muted">
              <span className="size-2 rounded-full" style={{ background: color }} />
              {title}
            </div>
            <Money value={value} size={20} weight={500} display />
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between rounded-[18px] bg-ink px-4 py-3 text-ink-text">
        <span className="text-[13px] font-medium opacity-75">Saldo líquido</span>
        <Money value={debts.net} size={18} weight={600} color="var(--ink-text)" />
      </div>
      <div className="mt-3 flex flex-col gap-px">
        {debts.items.map((debt) => {
          const receiving = debt.kind === "A_RECEBER";
          return (
            <Link className={row} key={debt.id} href="/dividas">
              <span
                className={`flex size-8 flex-none items-center justify-center rounded-full text-[12px] font-bold ${receiving ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg"}`}
              >
                {debt.counterpart.trim().charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-text">{debt.counterpart}</span>
              {debt.overdue && (
                <span className="rounded-full bg-neg-soft px-2 py-0.5 text-[11px] font-semibold text-neg">Vencida</span>
              )}
              <Money value={debt.amount} size={13.5} weight={650} color={receiving ? "var(--pos)" : "var(--text)"} />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
