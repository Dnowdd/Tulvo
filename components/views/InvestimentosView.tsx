"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ClassDonut } from "@/components/charts/ClassDonut";
import { TrendChart } from "@/components/charts/TrendChart";
import { HoldingActionsModal } from "@/components/investimentos/HoldingActionsModal";
import { HoldingModal } from "@/components/investimentos/HoldingModal";
import { AddBtn } from "@/components/ui/AddBtn";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Delta } from "@/components/ui/Delta";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Segmented } from "@/components/ui/Segmented";
import { Stat } from "@/components/ui/Stat";
import { pct } from "@/lib/format";
import type { HoldingDTO, PortfolioData } from "@/lib/investments";
import type { AccountOption } from "@/lib/transactions";
import { btn, card, emptyIc, iconBtn, label, num, page, statGrid, txRow } from "@/lib/ui";

type Period = "30d" | "12m" | "tudo";

const periodDays: Record<Period, number | null> = { "30d": 30, "12m": 365, tudo: null };

const HEADERS = ["asset", "value", "invested", "day", "return"] as const;
const ihGrid =
  "grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 md:grid-cols-[2fr_1.1fr_1.1fr_0.85fr_0.95fr] md:gap-4";

type ModalState =
  { type: "new" } | { type: "edit"; holding: HoldingDTO } | { type: "actions"; holding: HoldingDTO } | null;

interface InvestimentosViewProps {
  portfolio: PortfolioData;
  accounts: AccountOption[];
  pluggyEnabled: boolean;
}

export function InvestimentosView({ portfolio, accounts, pluggyEnabled }: InvestimentosViewProps) {
  const t = useTranslations("investments.view");
  const positions = useTranslations("pluggyPositions");
  const [period, setPeriod] = useState<Period>("12m");
  const [modal, setModal] = useState<ModalState>(null);

  const series = useMemo(() => {
    const days = periodDays[period];
    if (days == null || portfolio.history.length <= 2) return portfolio.history;
    return portfolio.history.slice(-Math.min(portfolio.history.length, days));
  }, [portfolio.history, period]);

  const periodOptions = (["30d", "12m", "tudo"] as const).map((value) => ({ value, label: t(`periods.${value}`) }));

  const isEmpty = portfolio.holdings.length === 0;

  return (
    <>
      <div className={page}>
        <PageHeader title={t("title")} sub={t("subtitle")}>
          {pluggyEnabled && (
            <Link className={btn} href="/open-finance/positions">
              <Icon name="plug" size={15} />
              {positions("open")}
            </Link>
          )}
          <AddBtn onClick={() => setModal({ type: "new" })}>{t("newHolding")}</AddBtn>
        </PageHeader>

        {isEmpty ? (
          <section className={`${card} col-span-12`}>
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <div className={emptyIc}>
                <Icon name="trend" size={26} sw={1.8} />
              </div>
              <span className="text-base font-semibold text-text">{t("empty.title")}</span>
              <span className="max-w-80 text-[13px] leading-relaxed text-muted">{t("empty.description")}</span>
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
              <Stat label={t("stats.portfolio")} span={3}>
                <Money value={portfolio.total} size={30} weight={450} display dimOpacity={0.45} />
              </Stat>
              <Stat label={t("stats.invested")} span={3} foot={t("stats.investedFoot")}>
                <Money value={portfolio.invested} size={30} weight={450} display dimOpacity={0.45} />
              </Stat>
              <Stat label={t("stats.profit")} span={3} foot={t("stats.profitFoot")}>
                <Money
                  value={portfolio.profit}
                  size={30}
                  weight={450}
                  display
                  dimOpacity={0.45}
                  color={portfolio.profit >= 0 ? "var(--pos)" : "var(--neg)"}
                />
                <Delta pct={portfolio.profitPct} />
              </Stat>
              <Stat label={t("stats.month")} span={3} foot={t("stats.monthFoot")}>
                <span
                  className={`${num} font-display text-[30px] font-[450] tracking-[-0.03em] ${portfolio.monthPct >= 0 ? "text-pos" : "text-neg"}`}
                >
                  {pct(portfolio.monthPct)}
                </span>
              </Stat>
            </div>

            <div className={statGrid}>
              <section className={`${card} col-span-12 lg:col-span-7`}>
                <div className="mb-4 flex items-center justify-between">
                  <span className={label}>{t("evolution.title")}</span>
                  <Segmented value={period} options={periodOptions} onChange={setPeriod} />
                </div>
                <div className="mb-2 flex items-end gap-3">
                  <Money value={portfolio.total} size={30} weight={450} display dimOpacity={0.45} />
                  <span className="pb-1">
                    <Delta pct={portfolio.dayPct} />
                  </span>
                </div>
                <div className="mt-2.5">
                  {series.length >= 2 ? (
                    <TrendChart data={series} height={150} />
                  ) : (
                    <div className="flex h-37.5 items-center justify-center text-[13px] text-faint">
                      {t("evolution.empty")}
                    </div>
                  )}
                </div>
              </section>

              <section className={`${card} col-span-12 lg:col-span-5`}>
                <CardLabel>{t("allocation.title")}</CardLabel>
                <div className="flex flex-1 items-center gap-5.5">
                  <div className="relative shrink-0">
                    <ClassDonut classes={portfolio.classes} total={portfolio.total} />
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-[11px] text-faint">{t("allocation.classes")}</span>
                      <span className={`${num} text-xl font-bold text-text`}>{portfolio.classes.length}</span>
                    </div>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-3">
                    {portfolio.classes.map((c) => (
                      <div key={c.name}>
                        <div className="mb-1 flex items-center gap-2">
                          <span
                            className="size-2.25 shrink-0 rounded-[3px]"
                            style={{ background: `var(--donut-${c.donut})` }}
                          />
                          <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted">{c.name}</span>
                          <span className={`${num} text-[12.5px] font-bold text-text`}>
                            {Math.round((c.value / portfolio.total) * 100)}%
                          </span>
                        </div>
                        <Bar pct={(c.value / portfolio.total) * 100} color={`var(--donut-${c.donut})`} height={5} />
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </div>

            <section className={`${card} col-span-12`}>
              <CardLabel>{t("holdings.title")}</CardLabel>
              <div className={`${ihGrid} border-b border-border px-2 pb-2.5 max-md:hidden`}>
                {HEADERS.map((header, i) => (
                  <span
                    key={header}
                    className={`text-[12.5px] font-semibold text-faint ${i >= 1 ? "text-right" : "text-left"}`}
                  >
                    {t(`holdings.headers.${header}`)}
                  </span>
                ))}
              </div>
              {portfolio.holdings.map((h) => (
                <button
                  className={`${ihGrid} ${txRow} w-full text-left`}
                  key={h.id}
                  onClick={() => setModal({ type: "actions", holding: h })}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="size-8.5 shrink-0 rounded-[9px] opacity-90"
                      style={{ background: `var(--donut-${h.donut})` }}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-text">{h.name}</div>
                      <div className="text-xs text-faint">
                        {h.assetClassLabel}
                        {h.valueSource === "bank" && ` · ${positions("bank")}`}
                      </div>
                    </div>
                  </div>
                  <span className="text-right">
                    <Money value={h.value} size={14} weight={650} />
                  </span>
                  <span className="hidden text-right md:block">
                    <Money value={h.invested} size={13.5} weight={550} color="var(--muted)" />
                  </span>
                  <span
                    className={`${num} hidden text-right text-[13px] font-semibold md:block ${h.dayPct >= 0 ? "text-pos" : "text-neg"}`}
                  >
                    {pct(h.dayPct)}
                  </span>
                  <span className="flex items-center justify-end gap-2">
                    <span className={`${num} text-[13.5px] font-bold ${h.rentPct >= 0 ? "text-pos" : "text-neg"}`}>
                      {pct(h.rentPct)}
                    </span>
                    <span
                      className={`${iconBtn} size-7`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setModal({ type: "edit", holding: h });
                      }}
                      title={t("holdings.edit")}
                    >
                      <Icon name="gear" size={14} />
                    </span>
                  </span>
                </button>
              ))}
            </section>
          </>
        )}
      </div>
      {modal?.type === "new" && <HoldingModal holding={null} onClose={() => setModal(null)} />}
      {modal?.type === "edit" && <HoldingModal holding={modal.holding} onClose={() => setModal(null)} />}
      {modal?.type === "actions" && (
        <HoldingActionsModal holding={modal.holding} accounts={accounts} onClose={() => setModal(null)} />
      )}
    </>
  );
}
