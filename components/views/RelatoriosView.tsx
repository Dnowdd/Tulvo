"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/config";
import { CashflowBars } from "@/components/charts/CashflowBars";
import { RecapReportsCard } from "@/components/recap/RecapReportsCard";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Delta } from "@/components/ui/Delta";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { Stat } from "@/components/ui/Stat";
import { hueColor } from "@/lib/colors";
import { exportReportPdf } from "@/lib/report-pdf";
import { REPORT_PERIOD_KEYS, type ReportData, type ReportPeriodKey } from "@/lib/report-types";
import { btn, card, emptyIc, label, link, num, page, statGrid } from "@/lib/ui";

interface RelatoriosViewProps {
  data: ReportData;
  period: ReportPeriodKey;
  recap: { years: number[]; initial: number };
}

function exportCsv(data: ReportData, period: ReportPeriodKey, headers: string[]) {
  const br = (n: number) => n.toFixed(2).replace(".", ",");
  const rows = [headers, ...data.flow.map((f) => [f.m, br(f.income), br(f.expense), br(f.income - f.expense)])];
  const csv = "﻿" + rows.map((r) => r.join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `relatorio-fluxo-${period}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function RelatoriosView({ data, period, recap }: RelatoriosViewProps) {
  const router = useRouter();
  const t = useTranslations("reports.view");
  const tPdf = useTranslations("reports.pdf");
  const locale = useLocale() as Locale;
  const [pending, startTransition] = useTransition();
  const [pdfBusy, setPdfBusy] = useState(false);

  const handlePeriod = (value: string) => {
    startTransition(() => router.push(`/relatorios?periodo=${value}`, { scroll: false }));
  };

  const handlePdf = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      await exportReportPdf(data, period, locale, tPdf);
    } finally {
      setPdfBusy(false);
    }
  };

  const periodOptions = REPORT_PERIOD_KEYS.map((value) => ({ value, label: t(`periods.${value}`) }));
  const csvHeaders = [t("csv.month"), t("csv.income"), t("csv.expense"), t("csv.balance")];
  const catMax = Math.max(...data.categories.map((c) => c.value), 1);
  const tagMax = Math.max(...data.tags.map((tag) => tag.total), 1);
  const hasData = data.flow.some((f) => f.income > 0 || f.expense > 0);

  return (
    <div className={page}>
      <PageHeader title={t("title")} sub={data.periodLabel}>
        <span className={`flex flex-wrap items-center gap-2.5 transition-opacity ${pending ? "opacity-60" : ""}`}>
          <Select value={period} options={periodOptions} onChange={handlePeriod} icon="bars" />
          <button className={btn} onClick={() => exportCsv(data, period, csvHeaders)} disabled={!hasData}>
            <Icon name="arrow-down" size={16} />
            CSV
          </button>
          <button className={btn} onClick={handlePdf} disabled={!hasData || pdfBusy}>
            {pdfBusy ? (
              <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
              <Icon name="arrow-down" size={16} />
            )}
            PDF
          </button>
        </span>
      </PageHeader>

      <div className={statGrid}>
        <Stat label={t("stats.avgIncome")} span={4}>
          <Money value={data.avgIncome} size={30} weight={450} display dimOpacity={0.45} color="var(--pos)" />
        </Stat>
        <Stat label={t("stats.avgExpense")} span={4}>
          <Money value={data.avgExpense} size={30} weight={450} display dimOpacity={0.45} color="var(--neg)" />
        </Stat>
        <Stat label={t("stats.saveRate")} span={4} foot={t("stats.saveRateFoot")}>
          <span className={`${num} font-display text-[30px] font-[450] tracking-[-0.03em] text-accent-soft-text`}>
            {data.saveRate.toFixed(0)}%
          </span>
        </Stat>
      </div>

      <div className={statGrid}>
        <section className={`${card} col-span-12 lg:col-span-8`}>
          <div className="mb-4 flex items-center justify-between">
            <span className={label}>{t("cashflow.title")}</span>
            <div className="flex gap-4">
              <span className="inline-flex items-center gap-1.75 text-[12.5px] text-muted">
                <span className="size-2.5 rounded-full bg-accent" />
                {t("cashflow.income")}
              </span>
              <span className="inline-flex items-center gap-1.75 text-[12.5px] text-muted">
                <span className="size-2.5 rounded-full bg-series" />
                {t("cashflow.expense")}
              </span>
            </div>
          </div>
          {hasData ? (
            <CashflowBars data={data.flow} />
          ) : (
            <div className="flex h-49 items-center justify-center text-[13px] text-faint">{t("cashflow.empty")}</div>
          )}
        </section>

        <section className={`${card} col-span-12 lg:col-span-4`}>
          <CardLabel>{t("categories.title")}</CardLabel>
          {data.categories.length > 0 ? (
            <div className="flex flex-1 flex-col justify-center gap-3.25">
              {data.categories.map((c, i) => {
                const delta = c.prev > 0 ? ((c.value - c.prev) / c.prev) * 100 : null;
                return (
                  <div key={c.name}>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-[13px] text-muted">
                        <span className="size-2.25 rounded-[3px]" style={{ background: `var(--donut-${i})` }} />
                        {c.name}
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <Money value={c.value} size={13} weight={650} />
                        {delta != null && Math.abs(delta) >= 0.5 && <Delta pct={delta} soft={false} invertColor />}
                      </span>
                    </div>
                    <Bar pct={(c.value / catMax) * 100} color={`var(--donut-${i})`} height={8} hatch />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2.5 py-6 text-center">
              <div className={emptyIc}>
                <Icon name="bars" size={22} sw={1.8} />
              </div>
              <span className="text-[13px] text-muted">{t("categories.empty", { month: data.refMonthLabel })}</span>
            </div>
          )}
        </section>
      </div>

      <section className={card} aria-labelledby="report-tags-title">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="report-tags-title" className={label}>
            {t("tags.title")}
          </h2>
          <span className="text-[12.5px] text-faint">{data.periodLabel}</span>
        </div>
        {data.tags.length > 0 ? (
          <ul className="grid grid-cols-1 gap-x-8 gap-y-1 lg:grid-cols-2">
            {data.tags.map((tag) => (
              <li key={tag.id}>
                <Link
                  href={`/extrato?tag=${encodeURIComponent(tag.id)}&cartao=1`}
                  prefetch={false}
                  aria-label={t("tags.viewAria", { name: tag.name })}
                  className="group -mx-2 flex flex-col gap-2 rounded-[14px] px-2 py-2.5 transition-colors outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="size-2.25 shrink-0 rounded-full"
                        style={{ background: hueColor(tag.hue) }}
                      />
                      <span className="truncate text-[13px] font-semibold text-text">{tag.name}</span>
                      <span className="shrink-0 text-[11.5px] text-faint">
                        {t("tags.entries", { count: tag.count })}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <Money value={tag.total} size={13} weight={650} />
                      <span className="text-faint transition-transform group-hover:translate-x-0.5">
                        <Icon name="chevron" size={12} />
                      </span>
                    </span>
                  </span>
                  <Bar pct={(tag.total / tagMax) * 100} color={hueColor(tag.hue)} height={6} />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2.5 py-6 text-center">
            <div className={emptyIc}>
              <Icon name="tag" size={21} sw={1.8} />
            </div>
            <span className="max-w-80 text-[13px] text-muted">{t("tags.empty")}</span>
            <Link href="/extrato" prefetch={false} className={link}>
              {t("tags.emptyAction")}
              <Icon name="chevron" size={12} />
            </Link>
          </div>
        )}
      </section>
      <RecapReportsCard years={recap.years} initial={recap.initial} />
    </div>
  );
}
