"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Delta } from "@/components/ui/Delta";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { generateMonthSummary, loadMonthSummary } from "@/lib/actions/ai-summary";
import type { MonthSummaryDTO } from "@/lib/ai/month-summary";
import type { AiStatus } from "@/lib/ai/models";
import { statementHref } from "@/lib/ai/sources";
import { monthDays } from "@/lib/ai/month-summary-math";
import { dayLabel, monthName } from "@/lib/dates";
import { fmt0 } from "@/lib/format";
import { btn, btnBrand, card, label, num } from "@/lib/ui";
import type { Locale } from "@/i18n/config";

interface MonthSummaryCardProps {
  months: readonly [string, string];
  initial: MonthSummaryDTO | null;
  status: Pick<AiStatus, "available" | "canEdit">;
}

const sectionTitle = "mb-2 text-[12px] font-semibold tracking-[0.04em] text-faint uppercase";

function categoryHref(month: string, categoryId: string | null) {
  if (!categoryId) return undefined;
  return statementHref({ ...monthDays(month), categoryId });
}

export function MonthSummaryCard({ months, initial, status }: MonthSummaryCardProps) {
  const t = useTranslations("dashboard.monthSummary");
  const locale = useLocale() as Locale;
  const [month, setMonth] = useState<string>(months[0]);
  const [cache, setCache] = useState<Record<string, MonthSummaryDTO | null>>({ [months[0]]: initial });
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [generating, startGenerating] = useTransition();
  const summary = cache[month];
  const loaded = month in cache;
  const name = (key: string) => {
    const text = monthName(Number(key.slice(5, 7)) - 1, locale);
    return text.charAt(0).toUpperCase() + text.slice(1);
  };

  const pick = (next: string) => {
    setMonth(next);
    setError(null);
    if (next in cache) return;
    startLoading(async () => {
      const result = await loadMonthSummary(next);
      if (result.ok) setCache((current) => ({ ...current, [next]: result.data }));
      else setError(result.error);
    });
  };

  const generate = () => {
    setError(null);
    startGenerating(async () => {
      const result = await generateMonthSummary(month);
      if (result.ok) setCache((current) => ({ ...current, [month]: result.data }));
      else setError(result.error);
    });
  };

  const busy = loading || generating;

  return (
    <section className={`${card} @container h-full`} aria-busy={busy}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 flex-none items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
            <Icon name="sparkle" size={15} />
          </span>
          <h2 className={`${label} truncate`}>{t("title")}</h2>
        </span>
        <Segmented
          value={month}
          onChange={pick}
          options={[
            { value: months[0], label: t("thisMonth") },
            { value: months[1], label: t("lastMonth") },
          ]}
        />
      </div>

      {!loaded || loading ? (
        <div className="flex items-center gap-2 py-6 text-[13px] text-faint">
          <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
          {t("loading")}
        </div>
      ) : summary ? (
        <SummaryBody summary={summary} name={name} locale={locale} />
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-[18px] bg-surface-2 p-4 @2xl:flex-row @2xl:items-center">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-[14.5px] font-semibold text-text">{t("emptyTitle", { month: name(month) })}</span>
            <span className="text-[13px] leading-relaxed text-muted">
              {status.available ? t("emptyBody") : status.canEdit ? t("offBody") : t("demoBody")}
            </span>
          </div>
          {status.available ? (
            <button type="button" className={btnBrand} onClick={generate} disabled={generating}>
              <Icon name="sparkle" size={15} />
              {generating ? t("generating") : t("generate", { month: name(month) })}
            </button>
          ) : (
            status.canEdit && (
              <Link className={btn} href="/conta">
                {t("configure")}
              </Link>
            )
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="mt-3 rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg">
          {error}
        </div>
      )}

      {summary && !loading && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-[12px] text-faint">
          <span>
            {t("generatedAt", { date: dayLabel(new Date(summary.generatedAt), locale) })}
            {summary.dataChanged && ` · ${t("dataChanged")}`}
            {summary.languageChanged && ` · ${t("languageChanged")}`}
          </span>
          {status.available && (
            <button type="button" className={`${btn} h-8 px-3 text-[12.5px]`} onClick={generate} disabled={generating}>
              <Icon name="refresh" size={13} />
              {generating ? t("generating") : t("regenerate")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function SummaryBody({
  summary,
  name,
  locale,
}: {
  summary: MonthSummaryDTO;
  name: (key: string) => string;
  locale: Locale;
}) {
  const t = useTranslations("dashboard.monthSummary");
  const { facts, narrative } = summary;
  const over = facts.budgets.filter((budget) => budget.status === "over").length;
  const warning = facts.budgets.filter((budget) => budget.status === "warning").length;
  const categoryName = (value: string | null) => value ?? t("uncategorized");

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        {narrative.headline && (
          <p className="font-display text-[20px] leading-snug font-semibold text-text">{narrative.headline}</p>
        )}
        {narrative.overview && <p className="text-[14px] leading-relaxed text-muted">{narrative.overview}</p>}
        {facts.inProgress && (
          <p className="text-[12px] text-faint">
            {t("inProgress", { days: facts.daysCovered, total: facts.daysInMonth })}
          </p>
        )}
      </div>

      <div className="grid gap-2 @lg:grid-cols-3">
        <div className="rounded-[18px] bg-surface-2 p-3.5">
          <div className="text-[12.5px] font-medium text-muted">{t("spent")}</div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Money value={facts.spending.total} size={19} weight={650} />
            {facts.spending.changePct != null && <Delta pct={facts.spending.changePct} invertColor />}
          </div>
          <div className={`${num} mt-1 text-[12px] text-faint`}>
            {t("vsLast", { amount: fmt0(facts.spending.previous), month: name(facts.previousMonth) })}
          </div>
        </div>
        <div className="rounded-[18px] bg-surface-2 p-3.5">
          <div className="text-[12.5px] font-medium text-muted">{t("income")}</div>
          <div className="mt-1">
            <Money value={facts.income.total} size={19} weight={650} />
          </div>
          <div className={`${num} mt-1 text-[12px] text-faint`}>
            {t("vsLast", { amount: fmt0(facts.income.previous), month: name(facts.previousMonth) })}
          </div>
        </div>
        <Link href="/orcamentos" className="rounded-[18px] bg-surface-2 p-3.5 transition hover:bg-surface-hover">
          <div className="text-[12.5px] font-medium text-muted">{t("budgets")}</div>
          <div className="mt-1 text-[15px] font-semibold text-text">
            {facts.budgets.length === 0
              ? t("noBudgets")
              : over > 0
                ? t("budgetsOver", { count: over })
                : warning > 0
                  ? t("budgetsWarning", { count: warning })
                  : t("budgetsOk")}
          </div>
          {facts.budgets.length > 0 && (
            <div className="mt-1 text-[12px] text-faint">{t("budgetsTotal", { count: facts.budgets.length })}</div>
          )}
        </Link>
      </div>

      <div className="grid gap-5 @2xl:grid-cols-2">
        <div>
          <h3 className={sectionTitle}>{t("changes")}</h3>
          {facts.biggestChanges.length === 0 ? (
            <p className="text-[13px] text-muted">{t("noChanges")}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {facts.biggestChanges.map((change) => {
                const href = categoryHref(facts.month, change.categoryId);
                const content = (
                  <>
                    <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-text">
                      {categoryName(change.name)}
                    </span>
                    <span className={`${num} text-[13px] font-semibold ${change.change > 0 ? "text-neg" : "text-pos"}`}>
                      {change.change > 0 ? "+" : "−"}
                      {fmt0(Math.abs(change.change))}
                    </span>
                  </>
                );
                return (
                  <li key={change.categoryId ?? "none"}>
                    {href ? (
                      <Link
                        href={href}
                        className="-mx-2 flex items-center gap-3 rounded-[12px] px-2 py-1.5 hover:bg-surface-2"
                      >
                        {content}
                      </Link>
                    ) : (
                      <div className="flex items-center gap-3 py-1.5">{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div>
          <h3 className={sectionTitle}>{t("unusual")}</h3>
          {facts.unusual.length === 0 ? (
            <p className="text-[13px] text-muted">{t("noUnusual")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {facts.unusual.map((item) => (
                <li key={`${item.date}-${item.description}`} className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-medium text-text">{item.description}</div>
                    <div className="text-[12px] text-faint">
                      {dayLabel(new Date(`${item.date}T00:00:00Z`), locale)} ·{" "}
                      {t("ratio", { ratio: item.ratio, typical: fmt0(item.typical) })}
                    </div>
                  </div>
                  <span className={`${num} text-[13px] font-semibold text-text`}>{fmt0(item.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {narrative.suggestions.length > 0 && (
        <div>
          <h3 className={sectionTitle}>{t("suggestions")}</h3>
          <ul className="flex flex-col gap-2">
            {narrative.suggestions.map((suggestion, i) => (
              <li key={i} className="flex gap-2.5 text-[13.5px] leading-relaxed text-text">
                <span className="mt-0.5 flex size-5 flex-none items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
                  <Icon name="check" size={11} sw={2.4} />
                </span>
                {suggestion}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
