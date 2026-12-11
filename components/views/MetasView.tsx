"use client";

import { useState } from "react";
import { Ring } from "@/components/charts/Ring";
import { GoalModal } from "@/components/metas/GoalModal";
import { GoalProgressModal } from "@/components/metas/GoalProgressModal";
import { AddBtn } from "@/components/ui/AddBtn";
import { Bar } from "@/components/ui/Bar";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { fmt0 } from "@/lib/format";
import { hueColor } from "@/lib/colors";
import type { GoalCofrinhoOption, GoalDTO, GoalsData } from "@/lib/goals";
import { card, emptyIc, iconBtn, num, page, statGrid, tag } from "@/lib/ui";

type ModalState = { type: "new" } | { type: "edit"; goal: GoalDTO } | { type: "progress"; goal: GoalDTO } | null;

interface MetasViewProps {
  data: GoalsData;
  cofrinhos: GoalCofrinhoOption[];
}

function foreseen(goal: GoalDTO) {
  if (goal.done) return "Concluída";
  if (goal.monthsLeft == null) return "Defina um aporte";
  return `${goal.monthsLeft} ${goal.monthsLeft === 1 ? "mês" : "meses"}`;
}

export function MetasView({ data, cofrinhos }: MetasViewProps) {
  const [modal, setModal] = useState<ModalState>(null);
  const { goals, totalCurrent, totalTarget, avgPct } = data;

  return (
    <>
      <div className={page}>
        <PageHeader title="Metas" sub="Objetivos financeiros e seu progresso">
          <AddBtn onClick={() => setModal({ type: "new" })}>Nova meta</AddBtn>
        </PageHeader>

        {goals.length === 0 ? (
          <section className={`${card} col-span-12`}>
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <div className={emptyIc}>
                <Icon name="target" size={26} sw={1.8} />
              </div>
              <span className="text-base font-semibold text-text">Você ainda não tem metas</span>
              <span className="max-w-80 text-[13px] leading-relaxed text-muted">
                Defina um objetivo e um aporte mensal para acompanhar o progresso e a previsão de conclusão.
              </span>
              <button
                className="mt-1 flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97]"
                onClick={() => setModal({ type: "new" })}
              >
                <Icon name="plus" size={16} sw={2.1} />
                Criar meta
              </button>
            </div>
          </section>
        ) : (
          <>
            <div className={statGrid}>
              <Stat label="Total guardado" span={4}>
                <Money value={totalCurrent} size={30} weight={450} display dimOpacity={0.45} />
              </Stat>
              <Stat label="Total dos objetivos" span={4}>
                <Money value={totalTarget} size={30} weight={450} display dimOpacity={0.45} color="var(--muted)" />
              </Stat>
              <Stat
                label="Progresso médio"
                span={4}
                foot={`${goals.length} ${goals.length === 1 ? "meta ativa" : "metas ativas"}`}
              >
                <span className={`${num} font-display text-[30px] font-[450] tracking-[-0.03em] text-accent-soft-text`}>
                  {avgPct.toFixed(0)}%
                </span>
              </Stat>
            </div>

            <div className={statGrid}>
              {goals.map((goal) => (
                <section className={`${card} col-span-12 md:col-span-6 xl:col-span-4`} key={goal.id}>
                  <div className="mb-4 flex items-center gap-3.5">
                    <div className="relative shrink-0">
                      <Ring pct={goal.pct} />
                      <span
                        className={`${num} absolute inset-0 flex items-center justify-center text-[13px] font-bold text-text`}
                      >
                        {Math.round(goal.pct)}%
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <span
                        className={`${tag} ${goal.done ? "bg-pos-soft text-pos" : "bg-accent-soft text-accent-soft-text"}`}
                      >
                        {goal.done
                          ? "Concluída"
                          : goal.cofrinhos.length
                            ? goal.cofrinhos.length === 1
                              ? "Cofrinho"
                              : "Cofrinhos"
                            : "Meta"}
                      </span>
                      <div className="mt-2 truncate text-base leading-tight font-bold text-text">{goal.name}</div>
                    </div>
                    <button
                      className={`${iconBtn} size-7 self-start`}
                      onClick={() => setModal({ type: "edit", goal })}
                      title="Editar meta"
                      aria-label={`Editar meta ${goal.name}`}
                    >
                      <Icon name="edit" size={15} />
                    </button>
                  </div>

                  <div className="mb-1 flex items-baseline gap-1.5">
                    <Money value={goal.current} size={21} weight={700} display dimOpacity={0.45} />
                    <span className={`${num} text-[13px] text-faint`}>/ {fmt0(goal.target)}</span>
                  </div>
                  <Bar pct={goal.pct} height={7} />

                  <div className="mt-4 flex items-end justify-between border-t border-border pt-3.5">
                    <div>
                      <div className="mb-0.75 text-[11.5px] text-faint">Aporte mensal</div>
                      <Money value={goal.monthly} size={14} weight={650} />
                    </div>
                    <div className="text-center">
                      <div className="mb-0.75 text-[11.5px] text-faint">Previsão</div>
                      <div className="text-sm font-[650] text-text">{foreseen(goal)}</div>
                    </div>
                    {goal.cofrinhos.length ? (
                      <div
                        className="min-w-0 text-right"
                        title={goal.cofrinhos.map((cofrinho) => cofrinho.name).join(", ")}
                      >
                        <div className="mb-0.75 text-[11.5px] text-faint">
                          {goal.cofrinhos.length === 1 ? "Cofrinho" : "Cofrinhos"}
                        </div>
                        <div className="flex max-w-32 items-center justify-end gap-1.5 text-sm font-[650] text-text">
                          <span className="flex shrink-0 -space-x-1">
                            {goal.cofrinhos.slice(0, 3).map((cofrinho) => (
                              <span
                                key={cofrinho.id}
                                aria-hidden="true"
                                className="size-2.5 rounded-full ring-2 ring-surface"
                                style={{ background: hueColor(cofrinho.hue) }}
                              />
                            ))}
                          </span>
                          <span className="truncate">{goal.cofrinhos[0].name}</span>
                          {goal.cofrinhos.length > 1 && (
                            <span className="shrink-0 text-xs text-faint">+{goal.cofrinhos.length - 1}</span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <button
                        className="flex h-8.5 cursor-pointer items-center gap-1.5 rounded-[18px] bg-accent-soft px-3.5 text-[12.5px] font-semibold text-accent-soft-text transition hover:brightness-[0.97] active:scale-[0.97]"
                        onClick={() => setModal({ type: "progress", goal })}
                      >
                        <Icon name="plus" size={14} sw={2.2} />
                        Guardar
                      </button>
                    )}
                  </div>
                </section>
              ))}

              <button
                className="col-span-12 flex min-h-37.5 cursor-pointer flex-col items-center justify-center gap-3 rounded-card border-[1.5px] border-dashed border-border-strong bg-transparent p-(--pad) transition hover:bg-surface-hover md:col-span-6 xl:col-span-4"
                onClick={() => setModal({ type: "new" })}
              >
                <div className={emptyIc}>
                  <Icon name="target" size={22} />
                </div>
                <span className="text-[14.5px] font-semibold text-text">Criar nova meta</span>
                <span className="text-[12.5px] text-faint">Defina um valor e um prazo</span>
              </button>
            </div>
          </>
        )}
      </div>
      {modal?.type === "new" && <GoalModal goal={null} cofrinhos={cofrinhos} onClose={() => setModal(null)} />}
      {modal?.type === "edit" && <GoalModal goal={modal.goal} cofrinhos={cofrinhos} onClose={() => setModal(null)} />}
      {modal?.type === "progress" && <GoalProgressModal goal={modal.goal} onClose={() => setModal(null)} />}
    </>
  );
}
