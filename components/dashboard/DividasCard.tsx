import Link from "next/link";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { DebtsSummary } from "@/lib/debts";
import { card, emptyIc } from "@/lib/ui";

interface DividasCardProps {
  debts: DebtsSummary;
}

export function DividasCard({ debts }: DividasCardProps) {
  if (debts.count === 0) {
    return (
      <section className={`${card} col-span-12`}>
        <CardLabel action="Registrar" href="/dividas">
          Dívidas
        </CardLabel>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
          <div className={emptyIc}>
            <Icon name="debt" size={24} sw={1.8} />
          </div>
          <span className="text-[14.5px] font-semibold text-text">Nada a receber ou pagar</span>
          <Link className="text-[12.5px] font-semibold text-accent-soft-text hover:underline" href="/dividas">
            Registrar dívida
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className={`${card} col-span-12`}>
      <CardLabel action="Ver dívidas" href="/dividas">
        Dívidas
      </CardLabel>
      <div className="flex flex-wrap items-center gap-x-10 gap-y-5">
        <div className="flex gap-9">
          <div>
            <div className="mb-1 text-[11.5px] font-semibold tracking-[0.03em] text-faint uppercase">A receber</div>
            <Money value={debts.toReceive} size={21} weight={700} display dimOpacity={0.45} color="var(--pos)" />
          </div>
          <div>
            <div className="mb-1 text-[11.5px] font-semibold tracking-[0.03em] text-faint uppercase">A pagar</div>
            <Money value={debts.toPay} size={21} weight={700} display dimOpacity={0.45} color="var(--neg)" />
          </div>
          <div>
            <div className="mb-1 text-[11.5px] font-semibold tracking-[0.03em] text-faint uppercase">Saldo líquido</div>
            <Money
              value={debts.net}
              size={21}
              weight={700}
              display
              dimOpacity={0.45}
              color={debts.net >= 0 ? "var(--pos)" : "var(--neg)"}
            />
          </div>
        </div>

        <div className="h-12 w-px shrink-0 bg-border" />

        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {debts.items.map((debt) => {
            const receiving = debt.kind === "A_RECEBER";
            return (
              <Link
                className="-mx-1 flex items-center gap-3 rounded-field px-1 py-0.5 transition-colors hover:bg-surface-hover"
                key={debt.id}
                href="/dividas"
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: receiving ? "var(--pos)" : "var(--neg)" }}
                />
                <span className="min-w-0 flex-1 truncate text-[13px] text-text">{debt.counterpart}</span>
                {debt.overdue && (
                  <span className="rounded-md bg-neg-soft px-1.5 py-0.5 text-[10px] font-bold tracking-[0.03em] text-neg uppercase">
                    Vencida
                  </span>
                )}
                <Money value={debt.amount} size={13} weight={650} color={receiving ? "var(--pos)" : "var(--muted)"} />
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
