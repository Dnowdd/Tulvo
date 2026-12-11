import Link from "next/link";
import { Bar } from "@/components/ui/Bar";
import { BoxIcon } from "@/components/ui/BoxIcon";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { CofrinhosData } from "@/lib/cofrinho-types";
import { fmt0 } from "@/lib/format";
import type { GoalsData } from "@/lib/goals";
import { card, cardlet, emptyIc, num } from "@/lib/ui";

interface MetasCardProps {
  goals: GoalsData;
  cofrinhos: CofrinhosData;
}

export function MetasCard({ goals, cofrinhos }: MetasCardProps) {
  const hasGoals = goals.goals.length > 0;
  const hasCofrinhos = cofrinhos.cofrinhos.length > 0;
  const header = (
    <CardLabel action="Metas" href="/metas" icon={<Icon name="target" size={15} />}>
      Metas e cofrinhos
    </CardLabel>
  );

  if (!hasGoals && !hasCofrinhos) {
    return (
      <section className={`${card} h-full`}>
        {header}
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
          <div className={emptyIc}>
            <Icon name="target" size={24} sw={1.8} />
          </div>
          <span className="text-[14.5px] font-semibold text-text">Nenhuma meta ainda</span>
          <Link className="text-[13px] font-semibold text-accent-soft-text hover:underline" href="/metas">
            Criar meta
          </Link>
        </div>
      </section>
    );
  }

  const top = goals.goals.slice(0, 4);

  return (
    <section className={`${card} h-full`}>
      {header}
      {hasGoals ? (
        <div className="grid flex-1 auto-rows-fr gap-2 sm:grid-cols-2">
          {top.map((goal, i) => (
            <Link className={`${cardlet} flex flex-col justify-between`} key={goal.id} href="/metas">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[13.5px] font-semibold text-text">{goal.name}</div>
                  <div className="text-[12px] text-faint">
                    {goal.done
                      ? "Concluída"
                      : goal.monthsLeft != null
                        ? `Faltam ${goal.monthsLeft} ${goal.monthsLeft === 1 ? "mês" : "meses"}`
                        : "Sem aporte definido"}
                  </div>
                </div>
                <span className={`${num} rounded-full bg-surface px-2 py-0.5 text-[12px] font-bold text-text`}>
                  {Math.round(goal.pct)}%
                </span>
              </div>
              <Bar pct={goal.pct} color={goal.done ? "var(--pos)" : i % 2 ? "var(--ink)" : "var(--accent)"} hatch />
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <Money value={goal.current} size={13.5} weight={600} />
                <span className={`${num} text-[12px] text-faint`}>de {fmt0(goal.target)}</span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="py-2 text-[13px] text-muted">Você ainda não definiu metas. Comece pelos cofrinhos.</div>
      )}

      {hasCofrinhos && (
        <Link
          className="mt-3 flex items-center gap-3 rounded-[18px] bg-pos-soft p-3.5 transition-transform duration-200 hover:-translate-y-0.5"
          href="/cofrinhos"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-pos">
            <BoxIcon name="coin" size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-semibold text-text">Cofrinhos</div>
            <div className="truncate text-[12px] text-muted">
              {cofrinhos.cofrinhos.length} {cofrinhos.cofrinhos.length === 1 ? "reserva" : "reservas"} rendendo 100% do
              CDI
            </div>
          </div>
          <Money value={cofrinhos.total} size={15} weight={650} />
        </Link>
      )}
    </section>
  );
}
