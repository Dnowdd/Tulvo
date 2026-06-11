import { Ring } from "@/components/charts/Ring";
import { AddBtn } from "@/components/ui/AddBtn";
import { Bar } from "@/components/ui/Bar";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { fmt0 } from "@/lib/format";
import { goals } from "@/lib/finance-data";
import { card, emptyIc, num, page, statGrid, tag } from "@/lib/ui";

export function MetasView() {
  const totalCurrent = goals.reduce((s, g) => s + g.current, 0);
  const totalTarget = goals.reduce((s, g) => s + g.target, 0);
  const avg = (totalCurrent / totalTarget) * 100;
  return (
    <div className={page}>
      <PageHeader title="Metas" sub="Objetivos financeiros e seu progresso">
        <AddBtn>Nova meta</AddBtn>
      </PageHeader>

      <div className={statGrid}>
        <Stat label="Total guardado" span={4}>
          <Money value={totalCurrent} size={25} weight={700} display dimOpacity={0.45} />
        </Stat>
        <Stat label="Total dos objetivos" span={4}>
          <Money value={totalTarget} size={25} weight={700} display dimOpacity={0.45} color="var(--muted)" />
        </Stat>
        <Stat label="Progresso médio" span={4} foot={`${goals.length} metas ativas`}>
          <span className={`${num} text-[25px] font-bold text-accent-soft-text`}>{avg.toFixed(0)}%</span>
        </Stat>
      </div>

      <div className={statGrid}>
        {goals.map((goal) => {
          const pct = (goal.current / goal.target) * 100;
          const months = Math.ceil((goal.target - goal.current) / goal.monthly);
          return (
            <section className={`${card} col-span-4`} key={goal.name}>
              <div className="mb-4 flex items-center gap-3.5">
                <div className="relative shrink-0">
                  <Ring pct={pct} />
                  <span className={`${num} absolute inset-0 flex items-center justify-center text-[13px] font-bold text-text`}>
                    {Math.round(pct)}%
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <span className={`${tag} bg-accent-soft text-accent-soft-text`}>{goal.tag}</span>
                  <div className="mt-2 text-base leading-tight font-bold text-text">{goal.name}</div>
                </div>
              </div>

              <div className="mb-1 flex items-baseline gap-1.5">
                <Money value={goal.current} size={21} weight={700} display dimOpacity={0.45} />
                <span className={`${num} text-[13px] text-faint`}>/ {fmt0(goal.target)}</span>
              </div>
              <Bar pct={pct} height={7} />

              <div className="mt-4 flex justify-between border-t border-border pt-3.5">
                <div>
                  <div className="mb-0.75 text-[11.5px] text-faint">Aporte mensal</div>
                  <Money value={goal.monthly} size={14} weight={650} />
                </div>
                <div className="text-right">
                  <div className="mb-0.75 text-[11.5px] text-faint">Previsão</div>
                  <div className="text-sm font-[650] text-text">{months} {months === 1 ? "mês" : "meses"}</div>
                </div>
              </div>
            </section>
          );
        })}

        <button className="col-span-4 flex min-h-37.5 cursor-pointer flex-col items-center justify-center gap-3 rounded-card border-[1.5px] border-dashed border-border-strong bg-transparent p-(--pad)">
          <div className={emptyIc}>
            <Icon name="target" size={22} />
          </div>
          <span className="text-[14.5px] font-semibold text-text">Criar nova meta</span>
          <span className="text-[12.5px] text-faint">Defina um valor e um prazo</span>
        </button>
      </div>
    </div>
  );
}
