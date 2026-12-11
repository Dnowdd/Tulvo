import Link from "next/link";
import { Ring } from "@/components/charts/Ring";
import { BoxIcon } from "@/components/ui/BoxIcon";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { CofrinhosData } from "@/lib/cofrinho-types";
import { fmt0 } from "@/lib/format";
import type { GoalsData } from "@/lib/goals";
import { card, emptyIc, num, row } from "@/lib/ui";

interface MetasCardProps {
  goals: GoalsData;
  cofrinhos: CofrinhosData;
}

export function MetasCard({ goals, cofrinhos }: MetasCardProps) {
  const hasGoals = goals.goals.length > 0;
  const hasCofrinhos = cofrinhos.cofrinhos.length > 0;

  if (!hasGoals && !hasCofrinhos) {
    return (
      <section className={`${card} col-span-12 lg:col-span-7`}>
        <CardLabel action="Nova meta" href="/metas">
          Metas &amp; cofrinhos
        </CardLabel>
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
    <section className={`${card} col-span-12 lg:col-span-7`}>
      <CardLabel action="Nova meta" href="/metas">
        Metas &amp; cofrinhos
      </CardLabel>

      {hasGoals ? (
        <div className="flex flex-col gap-px">
          {top.map((goal) => (
            <Link className={row} key={goal.id} href="/metas">
              <div className="relative shrink-0">
                <Ring pct={goal.pct} size={38} thickness={4.5} />
                <span
                  className={`${num} absolute inset-0 flex items-center justify-center text-[10px] font-bold text-text`}
                >
                  {Math.round(goal.pct)}%
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-semibold text-text">{goal.name}</div>
                <div className="text-[11.5px] text-faint">
                  {goal.done
                    ? "Concluída"
                    : goal.monthsLeft != null
                      ? `Faltam ${goal.monthsLeft} ${goal.monthsLeft === 1 ? "mês" : "meses"}`
                      : "Sem aporte definido"}
                </div>
              </div>
              <div className="text-right">
                <Money value={goal.current} size={13.5} weight={600} />
                <div className={`${num} text-[11.5px] text-faint`}>/ {fmt0(goal.target)}</div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="flex flex-1 items-center text-[13px] text-muted">
          Você ainda não definiu metas — comece pelos cofrinhos.
        </div>
      )}

      {hasCofrinhos && (
        <Link className={`${row} mt-2 border-t border-border pt-3`} href="/cofrinhos">
          <span className="flex size-8.5 shrink-0 items-center justify-center rounded-[10px] bg-pos-soft text-pos">
            <BoxIcon name="coin" size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-semibold text-text">Cofrinhos</div>
            <div className="text-[11.5px] text-faint">
              {cofrinhos.cofrinhos.length} {cofrinhos.cofrinhos.length === 1 ? "reserva" : "reservas"} · rendendo 100%
              do CDI
            </div>
          </div>
          <Money value={cofrinhos.total} size={14} weight={650} />
        </Link>
      )}
    </section>
  );
}
