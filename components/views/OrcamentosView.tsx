"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BudgetModal } from "@/components/orcamentos/BudgetModal";
import { statusBar, statusTag, statusText } from "@/components/orcamentos/status";
import { AddBtn } from "@/components/ui/AddBtn";
import { Bar } from "@/components/ui/Bar";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import type { BudgetCategoryOption, BudgetDTO, BudgetsData } from "@/lib/budgets";
import { hueColor } from "@/lib/colors";
import { fmt, fmt0 } from "@/lib/format";
import { card, emptyIc, iconBtn, num, page, statGrid, tag } from "@/lib/ui";

type ModalState = { type: "new" } | { type: "edit"; budget: BudgetDTO } | null;

interface OrcamentosViewProps {
  data: BudgetsData;
  categories: BudgetCategoryOption[];
  monthLabel: string;
  prevKey: string;
  nextKey: string | null;
  isCurrent: boolean;
}

const stepBtn = `${iconBtn} size-9`;

export function OrcamentosView({ data, categories, monthLabel, prevKey, nextKey, isCurrent }: OrcamentosViewProps) {
  const t = useTranslations("budgets.view");
  const ts = useTranslations("budgets.status");
  const [modal, setModal] = useState<ModalState>(null);
  const { budgets, totalLimit, totalSpent } = data;
  const left = totalLimit - totalSpent;
  const overCount = budgets.filter((budget) => budget.status === "over").length;

  return (
    <>
      <div className={page}>
        <PageHeader title={t("title")} sub={t("subtitle")}>
          <nav
            className="flex items-center gap-1 rounded-full bg-surface p-1 ring-1 ring-border/60"
            aria-label={monthLabel}
          >
            <Link className={stepBtn} href={`/orcamentos?mes=${prevKey}`} aria-label={t("month.previous")}>
              <span className="rotate-180">
                <Icon name="chevron" size={16} sw={2} />
              </span>
            </Link>
            <span className="min-w-34 px-1 text-center text-[13.5px] font-semibold text-text" aria-live="polite">
              {monthLabel}
            </span>
            {nextKey ? (
              <Link className={stepBtn} href={`/orcamentos?mes=${nextKey}`} aria-label={t("month.next")}>
                <Icon name="chevron" size={16} sw={2} />
              </Link>
            ) : (
              <span className="size-9" aria-hidden="true" />
            )}
          </nav>
          {!isCurrent && (
            <Link
              className="inline-flex h-10 items-center rounded-full bg-surface-2 px-4 text-[13px] font-semibold text-text transition-colors hover:bg-surface-hover"
              href="/orcamentos"
            >
              {t("month.current")}
            </Link>
          )}
          <AddBtn onClick={() => setModal({ type: "new" })}>{t("newBudget")}</AddBtn>
        </PageHeader>

        {budgets.length === 0 ? (
          <section className={`${card} col-span-12`}>
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <div className={emptyIc}>
                <Icon name="gauge" size={26} sw={1.8} />
              </div>
              <span className="text-base font-semibold text-text">{t("empty.title")}</span>
              <span className="max-w-90 text-[13px] leading-relaxed text-muted">{t("empty.description")}</span>
              <button
                className="mt-1 flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97]"
                onClick={() => setModal({ type: "new" })}
              >
                <Icon name="plus" size={16} sw={2.1} />
                {t("empty.action")}
              </button>
            </div>
          </section>
        ) : (
          <>
            <div className={statGrid}>
              <Stat label={t("stats.spent")} span={4} foot={t("stats.budgets", { count: budgets.length })}>
                <Money value={totalSpent} size={30} weight={450} display dimOpacity={0.45} />
              </Stat>
              <Stat label={t("stats.limits")} span={4}>
                <Money value={totalLimit} size={30} weight={450} display dimOpacity={0.45} color="var(--muted)" />
              </Stat>
              <Stat
                label={left >= 0 ? t("stats.left") : t("stats.overBy")}
                span={4}
                foot={t("stats.overCount", { count: overCount })}
              >
                <Money
                  value={Math.abs(left)}
                  size={30}
                  weight={450}
                  display
                  dimOpacity={0.45}
                  color={left >= 0 ? "var(--text)" : "var(--neg)"}
                />
              </Stat>
            </div>

            <div className={statGrid}>
              {budgets.map((budget) => (
                <section className={`${card} col-span-12 md:col-span-6 xl:col-span-4`} key={budget.id}>
                  <div className="mb-4 flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-1.5 size-2.5 shrink-0 rounded-full"
                      style={{ background: hueColor(budget.hue) }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-base leading-tight font-bold text-text">{budget.categoryName}</div>
                      <span className={`${tag} mt-2 inline-block ${statusTag[budget.status]}`}>
                        {ts(budget.status)}
                      </span>
                    </div>
                    <button
                      className={`${iconBtn} size-7`}
                      onClick={() => setModal({ type: "edit", budget })}
                      title={t("budget.edit")}
                      aria-label={t("budget.editNamed", { name: budget.categoryName })}
                    >
                      <Icon name="edit" size={15} />
                    </button>
                  </div>

                  <div className="mb-2 flex items-baseline gap-1.5">
                    <Money value={budget.spent} size={24} weight={450} display dimOpacity={0.45} />
                    <span className={`${num} text-[13px] text-faint`}>
                      {t("budget.ofLimit", { limit: fmt0(budget.limit) })}
                    </span>
                  </div>
                  <Bar pct={budget.pct} height={7} color={statusBar[budget.status]} />

                  <div className="mt-3 flex items-center justify-between gap-3 text-[12.5px]">
                    <span className={`font-semibold ${statusText[budget.status]}`}>
                      {budget.remaining >= 0
                        ? t("budget.remaining", { amount: fmt(budget.remaining) })
                        : t("budget.over", { amount: fmt(-budget.remaining) })}
                    </span>
                    <span className={`${num} text-faint`}>{t("budget.used", { pct: Math.round(budget.pct) })}</span>
                  </div>
                </section>
              ))}

              <button
                className="col-span-12 flex min-h-37.5 cursor-pointer flex-col items-center justify-center gap-3 rounded-card border-[1.5px] border-dashed border-border-strong bg-transparent p-(--pad) transition hover:bg-surface-hover md:col-span-6 xl:col-span-4"
                onClick={() => setModal({ type: "new" })}
              >
                <div className={emptyIc}>
                  <Icon name="gauge" size={22} />
                </div>
                <span className="text-[14.5px] font-semibold text-text">{t("newCard.title")}</span>
                <span className="text-[12.5px] text-faint">{t("newCard.description")}</span>
              </button>
            </div>
          </>
        )}
      </div>
      {modal?.type === "new" && <BudgetModal budget={null} categories={categories} onClose={() => setModal(null)} />}
      {modal?.type === "edit" && (
        <BudgetModal budget={modal.budget} categories={categories} onClose={() => setModal(null)} />
      )}
    </>
  );
}
