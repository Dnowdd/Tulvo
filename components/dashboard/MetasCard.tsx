import Link from "next/link";
import { Ring } from "@/components/charts/Ring";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { fmt0 } from "@/lib/format";
import type { GoalsData } from "@/lib/goals";
import { card, emptyIc, num, row } from "@/lib/ui";

interface MetasCardProps {
  goals: GoalsData;
}

export function MetasCard({ goals }: MetasCardProps) {
  if (goals.goals.length === 0) {
    return (
      <section className={`${card} col-span-7`}>
        <CardLabel action="Nova meta" href="/metas">Metas &amp; cofrinhos</CardLabel>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
          <div className={emptyIc}>
            <Icon name="target" size={26} sw={1.8} />
          </div>
          <span className="text-[14.5px] font-semibold text-text">Nenhuma meta ainda</span>
          <Link className="text-[12.5px] font-semibold text-accent-soft-text hover:underline" href="/metas">
            Criar meta
          </Link>
        </div>
      </section>
    );
  }

  const top = goals.goals.slice(0, 3);

  return (
    <section className={`${card} col-span-7`}>
      <CardLabel action="Nova meta" href="/metas">Metas &amp; cofrinhos</CardLabel>
      <div className="mb-3.5 flex items-end gap-2.5">
        <Money value={goals.totalCurrent} size={28} weight={700} display dimOpacity={0.45} />
        <span className={`${num} pb-1 text-[13px] text-faint`}>guardado de {fmt0(goals.totalTarget)}</span>
      </div>
      <div className="flex flex-col gap-px">
        {top.map((goal) => (
          <Link className={row} key={goal.id} href="/metas">
            <div className="relative shrink-0">
              <Ring pct={goal.pct} size={38} thickness={4.5} />
              <span className={`${num} absolute inset-0 flex items-center justify-center text-[10px] font-bold text-text`}>
                {Math.round(goal.pct)}%
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13.5px] font-semibold text-text">{goal.name}</div>
              <div className="text-[11.5px] text-faint">
                {goal.done ? "Concluída" : goal.monthsLeft != null ? `Faltam ${goal.monthsLeft} ${goal.monthsLeft === 1 ? "mês" : "meses"}` : "Sem aporte definido"}
              </div>
            </div>
            <div className="text-right">
              <Money value={goal.current} size={13.5} weight={600} />
              <div className={`${num} text-[11.5px] text-faint`}>/ {fmt0(goal.target)}</div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
