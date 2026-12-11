"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AnimatePresence, motion } from "motion/react";
import { TrendChart } from "@/components/charts/TrendChart";
import { Delta } from "@/components/ui/Delta";
import { Guilloche } from "@/components/ui/Guilloche";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { fmt0 } from "@/lib/format";
import type { NetWorthBreakdown, NetWorthPoint } from "@/lib/net-worth";
import { card } from "@/lib/ui";

type Period = "mes" | "ano" | "tudo";

const periodDays: Record<Period, number | null> = { mes: 30, ano: 365, tudo: null };
const periodKeys = { mes: "month", ano: "year", tudo: "all" } as const;

interface PatrimonioCardProps {
  netWorth: NetWorthBreakdown;
  history: NetWorthPoint[];
}

export function PatrimonioCard({ netWorth, history }: PatrimonioCardProps) {
  const t = useTranslations("dashboard.netWorth");
  const [period, setPeriod] = useState<Period>("mes");
  const periodOptions = [
    { value: "mes", label: t("periods.month") },
    { value: "ano", label: t("periods.year") },
    { value: "tudo", label: t("periods.all") },
  ] as const;

  const points = useMemo(() => {
    const days = periodDays[period];
    if (days == null) return history;
    const cutoff = new Date();
    cutoff.setUTCDate(cutoff.getUTCDate() - days);
    const cutoffIso = cutoff.toISOString().slice(0, 10);
    return history.filter((point) => point.date >= cutoffIso);
  }, [history, period]);

  const series = points.map((point) => point.total);
  const first = series[0] ?? netWorth.total;
  const deltaAbs = netWorth.total - first;
  const deltaPct = first !== 0 ? (deltaAbs / Math.abs(first)) * 100 : 0;

  const splits: [string, number][] = [
    [t("splits.accounts"), netWorth.accountsTotal],
    [t("splits.savingsBoxes"), netWorth.cofrinhosTotal],
    [t("splits.investments"), netWorth.investmentsTotal],
    [t("splits.cards"), -netWorth.cardsDebt],
  ];

  return (
    <section className={`${card} mf-note relative h-full overflow-hidden`}>
      <Guilloche />
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="text-[14px] font-medium text-white/80">{t("title")}</span>
          <div className="mt-2">
            <Money value={netWorth.total} size="clamp(36px, 10.5vw, 56px)" weight={400} display dimOpacity={0.5} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            {series.length >= 2 ? (
              <>
                <Delta pct={deltaPct} />
                <span className="text-[13px] text-white/75">
                  {deltaAbs >= 0 ? "+" : "−"}
                  {fmt0(Math.abs(deltaAbs))} {t(`captions.${periodKeys[period]}`)}
                </span>
              </>
            ) : (
              <span className="text-[13px] text-white/75">{t("historyHint")}</span>
            )}
          </div>
        </div>
        <Segmented value={period} options={periodOptions} onChange={setPeriod} tone="onAccent" />
      </div>
      <div className="relative mt-4 mb-4 flex-1">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={period}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25 }}
          >
            {series.length >= 2 ? (
              <TrendChart data={series} />
            ) : (
              <div className="flex h-26 items-center justify-center text-[13px] text-white/70">{t("noChart")}</div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="relative grid grid-cols-2 gap-2 sm:grid-cols-4">
        {splits.map(([title, value], i) => (
          <motion.div
            key={title}
            className="rounded-[18px] bg-white/12 px-3.5 py-3 backdrop-blur-sm"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 + i * 0.06, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="mb-1 text-xs text-white/70">{title}</div>
            <Money value={value} size={15.5} weight={600} color="#fff" />
          </motion.div>
        ))}
      </div>
    </section>
  );
}
