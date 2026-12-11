"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CashflowBars } from "@/components/charts/CashflowBars";
import { Bar } from "@/components/ui/Bar";
import { CardLabel } from "@/components/ui/CardLabel";
import { Delta } from "@/components/ui/Delta";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { Stat } from "@/components/ui/Stat";
import { exportReportPdf } from "@/lib/report-pdf";
import { REPORT_PERIODS, type ReportData, type ReportPeriodKey } from "@/lib/report-types";
import { btn, card, emptyIc, label, num, page, statGrid } from "@/lib/ui";

interface RelatoriosViewProps {
  data: ReportData;
  period: ReportPeriodKey;
}

function exportCsv(data: ReportData, period: ReportPeriodKey) {
  const br = (n: number) => n.toFixed(2).replace(".", ",");
  const rows = [
    ["Mês", "Receitas", "Despesas", "Saldo"],
    ...data.flow.map((f) => [f.m, br(f.income), br(f.expense), br(f.income - f.expense)]),
  ];
  const csv = "﻿" + rows.map((r) => r.join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `relatorio-fluxo-${period}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function RelatoriosView({ data, period }: RelatoriosViewProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [pdfBusy, setPdfBusy] = useState(false);

  const handlePeriod = (value: string) => {
    startTransition(() => router.push(`/relatorios?periodo=${value}`, { scroll: false }));
  };

  const handlePdf = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      await exportReportPdf(data, period);
    } finally {
      setPdfBusy(false);
    }
  };

  const catMax = Math.max(...data.categories.map((c) => c.value), 1);
  const hasData = data.flow.some((f) => f.income > 0 || f.expense > 0);

  return (
    <div className={page}>
      <PageHeader title="Relatórios" sub={data.periodLabel}>
        <span className={`flex flex-wrap items-center gap-2.5 transition-opacity ${pending ? "opacity-60" : ""}`}>
          <Select value={period} options={REPORT_PERIODS} onChange={handlePeriod} icon="bars" />
          <button className={btn} onClick={() => exportCsv(data, period)} disabled={!hasData}>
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
        <Stat label="Receita média / mês" span={4}>
          <Money value={data.avgIncome} size={30} weight={450} display dimOpacity={0.45} color="var(--pos)" />
        </Stat>
        <Stat label="Despesa média / mês" span={4}>
          <Money value={data.avgExpense} size={30} weight={450} display dimOpacity={0.45} color="var(--neg)" />
        </Stat>
        <Stat label="Taxa de poupança" span={4} foot="Quanto da renda você guarda">
          <span className={`${num} font-display text-[30px] font-[450] tracking-[-0.03em] text-accent-soft-text`}>
            {data.saveRate.toFixed(0)}%
          </span>
        </Stat>
      </div>

      <div className={statGrid}>
        <section className={`${card} col-span-12 lg:col-span-8`}>
          <div className="mb-4 flex items-center justify-between">
            <span className={label}>Fluxo de caixa</span>
            <div className="flex gap-4">
              <span className="inline-flex items-center gap-1.75 text-[12.5px] text-muted">
                <span className="size-2.5 rounded-full bg-accent" />
                Receitas
              </span>
              <span className="inline-flex items-center gap-1.75 text-[12.5px] text-muted">
                <span className="size-2.5 rounded-full bg-ink" />
                Despesas
              </span>
            </div>
          </div>
          {hasData ? (
            <CashflowBars data={data.flow} />
          ) : (
            <div className="flex h-49 items-center justify-center text-[13px] text-faint">
              Sem lançamentos no período
            </div>
          )}
        </section>

        <section className={`${card} col-span-12 lg:col-span-4`}>
          <CardLabel>Categorias vs mês anterior</CardLabel>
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
              <span className="text-[13px] text-muted">Sem despesas em {data.refMonthLabel}</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
