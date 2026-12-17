"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/config";
import { TaxCategoriesModal } from "@/components/imposto/TaxCategoriesModal";
import { TaxIdField } from "@/components/imposto/TaxIdField";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { Stat } from "@/components/ui/Stat";
import { money2 } from "@/lib/format";
import { buildTaxSections, taxSectionsToCsv, type TaxExportTranslator } from "@/lib/tax-export";
import type { DeductibleRole, IncomeKind } from "@/lib/tax-math";
import { exportTaxPdf } from "@/lib/tax-pdf";
import { ASSET_CODES, DEBT_CODES, type TaxAssetRow, type TaxReportData } from "@/lib/tax-types";
import { btn, card, emptyIc, label, num, page, statGrid, tag } from "@/lib/ui";

interface ImpostoRendaViewProps {
  data: TaxReportData;
}

const valueCol = "w-24 shrink-0 text-right sm:w-32";

function Amount({ value, muted = false }: { value: number | null; muted?: boolean }) {
  if (value == null) return <span className="text-[13px] text-faint">—</span>;
  return <Money value={value} size={13.5} weight={muted ? 500 : 650} color={muted ? "var(--muted)" : "var(--text)"} />;
}

function SectionHead({ title, form, note, action }: { title: string; form: string; note: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className={label}>{title}</h2>
          {form !== title && <span className={`${tag} bg-accent-soft text-accent-soft-text`}>{form}</span>}
        </div>
        {action}
      </div>
      <p className="max-w-3xl text-[12.5px] leading-[1.5] text-muted">{note}</p>
    </div>
  );
}

function BalanceRow({
  name,
  meta,
  previous,
  current,
  title,
}: {
  name: string;
  meta: (string | null)[];
  previous: number | null;
  current: number | null;
  title?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border/40 py-2.5 last:border-0">
      <div className="flex w-full min-w-0 flex-col gap-0.5 sm:w-auto sm:flex-1">
        <span className="truncate text-[13.5px] font-semibold text-text">{name}</span>
        <span className={`${num} text-[11.5px] text-faint`}>{meta.filter(Boolean).join(" · ")}</span>
      </div>
      <span className={`${valueCol} max-sm:ml-auto`} title={title}>
        <Amount value={previous} muted />
      </span>
      <span className={valueCol} title={title}>
        <Amount value={current} />
      </span>
    </div>
  );
}

function ColumnHead({ first, previous, current }: { first?: string; previous: string; current: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-border/70 pb-2 text-[11.5px] font-semibold text-faint">
      <span className="min-w-0 flex-1 truncate">{first}</span>
      <span className={valueCol}>{previous}</span>
      <span className={valueCol}>{current}</span>
    </div>
  );
}

function TotalRow({ text, previous, current }: { text: string; previous: number; current: number }) {
  return (
    <div className="mt-1 flex items-center gap-3 border-t border-border/70 pt-3">
      <span className="min-w-0 flex-1 text-[13px] font-semibold text-text">{text}</span>
      <span className={valueCol}>
        <Money value={previous} size={14} weight={700} />
      </span>
      <span className={valueCol}>
        <Money value={current} size={14} weight={700} />
      </span>
    </div>
  );
}

function downloadCsv(content: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8;" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ImpostoRendaView({ data }: ImpostoRendaViewProps) {
  const router = useRouter();
  const t = useTranslations("tax.view");
  const tExport = useTranslations("tax.export");
  const locale = useLocale() as Locale;
  const [pending, startTransition] = useTransition();
  const [pdfBusy, setPdfBusy] = useState(false);
  const [mappingOpen, setMappingOpen] = useState(false);

  const next = data.year + 1;
  const onPrevious = t("onDate", { date: data.previousDate });
  const onCurrent = t("onDate", { date: data.currentDate });
  const translate: TaxExportTranslator = (key, values) => tExport(key as never, values as never);
  const fileBase = `imposto-de-renda-${data.year}`;

  const yearOptions = data.years.map((year) => ({
    value: String(year),
    label: year === data.years[0] ? t("yearOptionInProgress", { year }) : t("yearOption", { year }),
  }));

  const handleYear = (value: string) => {
    startTransition(() => router.push(`/imposto-de-renda?ano=${value}`, { scroll: false }));
  };

  const handleCsv = () => {
    const sections = buildTaxSections(data, translate);
    downloadCsv(
      taxSectionsToCsv(tExport("title", { year: String(data.year) }), t("disclaimer"), sections),
      `${fileBase}.csv`,
    );
  };

  const handlePdf = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      await exportTaxPdf(
        buildTaxSections(data, translate),
        {
          title: tExport("title", { year: String(data.year) }),
          subtitle: tExport("subtitle", { year: String(data.year), next: String(next) }),
          disclaimer: `${t("disclaimerTitle")}. ${t("disclaimer")}`,
          empty: tExport("empty"),
          generatedOn: (date) => tExport("generatedOn", { date }),
          page: (current, total) => tExport("page", { page: current, total }),
        },
        locale,
        `${fileBase}.pdf`,
      );
    } finally {
      setPdfBusy(false);
    }
  };

  const assetGroups: { key: "accounts" | "jars" | "holdings" | "receivables"; rows: TaxAssetRow[] }[] = [
    { key: "accounts", rows: data.accounts },
    { key: "jars", rows: data.jars },
    { key: "holdings", rows: data.holdings },
    { key: "receivables", rows: data.receivables },
  ];
  const hasAssets = assetGroups.some((group) => group.rows.length > 0);
  const incomeKinds: IncomeKind[] = ["salary", "other", "yield"];
  const roles: DeductibleRole[] = ["health", "education"];
  const hasMapping = data.categories.some((category) => category.role != null);
  const incomeTotal = data.incomeTotals.salary + data.incomeTotals.other + data.incomeTotals.yield;
  const deductibleTotal = data.deductibleTotals.health + data.deductibleTotals.education;

  return (
    <div className={page}>
      <PageHeader title={t("title")} sub={t("sub", { year: String(data.year), next: String(next) })}>
        <span className={`flex flex-wrap items-center gap-2.5 transition-opacity ${pending ? "opacity-60" : ""}`}>
          <Select
            value={String(data.year)}
            options={yearOptions}
            onChange={handleYear}
            icon="calendar"
            label={t("yearLabel")}
          />
          <button className={btn} onClick={handleCsv}>
            <Icon name="arrow-down" size={16} />
            {t("export.csv")}
          </button>
          <button className={btn} onClick={handlePdf} disabled={pdfBusy}>
            {pdfBusy ? (
              <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
              <Icon name="arrow-down" size={16} />
            )}
            {t("export.pdf")}
          </button>
        </span>
      </PageHeader>

      <section
        aria-label={t("disclaimerTitle")}
        className="flex gap-3 rounded-card bg-accent-soft px-4 py-3.5 text-accent-soft-text md:px-5"
      >
        <span className="mt-0.5 shrink-0">
          <Icon name="help" size={18} />
        </span>
        <div className="flex flex-col gap-1 text-[13px] leading-[1.5]">
          <strong className="font-semibold">{t("disclaimerTitle")}</strong>
          <span>{t("disclaimer")}</span>
          {data.inProgress && <span className="font-semibold">{t("inProgress", { year: String(data.year) })}</span>}
        </div>
      </section>

      <div className={statGrid}>
        <Stat label={t("stats.assets", { date: data.currentDate })}>
          <Money value={data.assetTotals.current} size={26} weight={450} display />
        </Stat>
        <Stat label={t("stats.debts", { date: data.currentDate })}>
          <Money value={data.debtTotals.current} size={26} weight={450} display />
        </Stat>
        <Stat label={t("stats.income")}>
          <Money value={incomeTotal} size={26} weight={450} display color="var(--pos)" />
        </Stat>
        <Stat label={t("stats.deductible")}>
          <Money value={deductibleTotal} size={26} weight={450} display />
        </Stat>
      </div>

      <section className={card}>
        <SectionHead title={t("assets.title")} form={t("assets.form")} note={t("assets.intro")} />
        {hasAssets ? (
          <div className="flex flex-col gap-5">
            <ColumnHead previous={onPrevious} current={onCurrent} />
            {assetGroups
              .filter((group) => group.rows.length > 0)
              .map((group) => (
                <div key={group.key} className="flex flex-col">
                  <h3 className="text-[13px] font-semibold text-text">{t(`assets.groups.${group.key}.title`)}</h3>
                  <p className="mt-0.5 mb-1.5 max-w-3xl text-[12px] leading-[1.45] text-faint">
                    {t(`assets.groups.${group.key}.note`)}
                  </p>
                  {group.rows.map((row) => {
                    const code = ASSET_CODES[row.codeKey];
                    const detail = row.cost != null ? tExport(`classes.${row.detail}` as never) : row.detail;
                    return (
                      <BalanceRow
                        key={row.id}
                        name={row.name}
                        meta={[
                          t("groupCode", { group: code.group, code: code.code }),
                          detail,
                          row.cost != null ? t("invested", { value: `R$ ${money2(row.cost)}` }) : null,
                        ]}
                        previous={row.previous}
                        current={row.current}
                        title={row.cost != null ? t("marketValue") : undefined}
                      />
                    );
                  })}
                </div>
              ))}
            <TotalRow text={t("total")} previous={data.assetTotals.previous} current={data.assetTotals.current} />
          </div>
        ) : (
          <EmptyState icon="wallet" text={t("assets.empty")} />
        )}
      </section>

      <section className={card}>
        <SectionHead title={t("debts.title")} form={t("debts.form")} note={t("debts.note")} />
        {data.debts.length > 0 ? (
          <div className="flex flex-col">
            <ColumnHead previous={onPrevious} current={onCurrent} />
            {data.debts.map((row) => (
              <BalanceRow
                key={row.id}
                name={row.name}
                meta={[t("debtCode", { code: DEBT_CODES[row.codeKey] }), row.detail]}
                previous={row.previous}
                current={row.current}
              />
            ))}
            <TotalRow text={t("total")} previous={data.debtTotals.previous} current={data.debtTotals.current} />
          </div>
        ) : (
          <EmptyState icon="debt" text={t("debts.empty")} />
        )}
      </section>

      <section className={card}>
        <SectionHead title={t("income.title")} form={t("income.form")} note={t("income.note")} />
        {data.income.length > 0 ? (
          <div className="flex flex-col gap-5">
            {incomeKinds
              .filter((kind) => data.income.some((row) => row.kind === kind))
              .map((kind) => (
                <div key={kind} className="flex flex-col">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-border/70 pb-2">
                    <div className="flex min-w-0 flex-col">
                      <h3 className="text-[13px] font-semibold text-text">{t(`income.kinds.${kind}`)}</h3>
                      <span className="text-[11.5px] text-faint">{t(`income.where.${kind}`)}</span>
                    </div>
                    <Money value={data.incomeTotals[kind]} size={14} weight={700} color="var(--pos)" />
                  </div>
                  {data.income
                    .filter((row) => row.kind === kind)
                    .map((row) => (
                      <div
                        key={row.key}
                        className="flex items-center gap-3 border-b border-border/40 py-2.5 last:border-0"
                      >
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate text-[13.5px] font-semibold text-text">{row.payer}</span>
                          <span className="truncate text-[11.5px] text-faint">
                            {[row.category, t("entries", { count: row.count })].filter(Boolean).join(" · ")}
                          </span>
                        </div>
                        <Amount value={row.total} />
                      </div>
                    ))}
                </div>
              ))}
          </div>
        ) : (
          <EmptyState icon="trend" text={t("income.empty", { year: String(data.year) })} />
        )}
      </section>

      <section className={card}>
        <SectionHead
          title={t("payments.title")}
          form={t("payments.form")}
          note={t("payments.note")}
          action={
            <button className={btn} onClick={() => setMappingOpen(true)}>
              <Icon name="gear" size={16} />
              {t("payments.categories")}
            </button>
          }
        />
        {data.deductible.length > 0 ? (
          <div className="flex flex-col gap-5">
            {roles
              .filter((role) => data.deductible.some((row) => row.role === role))
              .map((role) => (
                <div key={role} className="flex flex-col">
                  <div className="flex items-center gap-3 border-b border-border/70 pb-2">
                    <h3 className="min-w-0 flex-1 text-[13px] font-semibold text-text">
                      {t(`payments.roles.${role}`)}
                    </h3>
                    <span className="hidden w-44 text-[11.5px] font-semibold text-faint sm:block">
                      {t("payments.taxId")}
                    </span>
                    <span className={valueCol}>
                      <Money value={data.deductibleTotals[role]} size={14} weight={700} />
                    </span>
                  </div>
                  {data.deductible
                    .filter((row) => row.role === role)
                    .map((row) => (
                      <div
                        key={row.id}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-border/40 py-2.5 last:border-0 sm:flex"
                      >
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate text-[13.5px] font-semibold text-text">{row.payee}</span>
                          <span className="text-[11.5px] text-faint">{t("entries", { count: row.count })}</span>
                        </div>
                        <span className={`${valueCol} sm:order-last`}>
                          <Amount value={row.total} />
                        </span>
                        <div className="col-span-2 sm:col-span-1">
                          <TaxIdField payeeKey={row.key} payee={row.payee} initial={row.taxId} />
                        </div>
                      </div>
                    ))}
                </div>
              ))}
          </div>
        ) : (
          <EmptyState
            icon="receipt"
            text={hasMapping ? t("payments.empty", { year: String(data.year) }) : t("payments.noMapping")}
          />
        )}
      </section>

      {mappingOpen && (
        <TaxCategoriesModal
          categories={data.categories}
          suggested={!data.mappingSaved}
          onClose={() => setMappingOpen(false)}
        />
      )}
    </div>
  );
}

function EmptyState({ icon, text }: { icon: "wallet" | "debt" | "trend" | "receipt"; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 py-6 text-center">
      <div className={emptyIc}>
        <Icon name={icon} size={21} sw={1.8} />
      </div>
      <span className="max-w-80 text-[13px] text-muted">{text}</span>
    </div>
  );
}
