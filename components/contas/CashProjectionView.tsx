"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { DatePicker } from "@/components/ui/DatePicker";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import type { getCashProjection } from "@/lib/cash-projection-data";
import { btn, card, page, tag } from "@/lib/ui";

type Projection = Awaited<ReturnType<typeof getCashProjection>>;
const ROUTE = "/open-finance/cash-projection";
const INITIAL_VISIBLE = 12;

export function CashProjectionView({ data }: { data: Projection }) {
  const t = useTranslations("cashProjection");
  const format = useFormatter();
  const router = useRouter();
  const [pending, startNavigation] = useTransition();
  const [visible, setVisible] = useState(INITIAL_VISIBLE);
  const [filter, setFilter] = useState<"all" | "confirmed" | "estimated">("all");

  const date = (day: string) => format.dateTime(new Date(day), { dateStyle: "medium", timeZone: "UTC" });
  const totals = { confirmed: 0, estimated: 0 };
  for (const commitment of data.commitments) totals[commitment.confidence] += commitment.amountCents;
  const income = data.incomes.reduce((sum, item) => sum + item.amountCents, 0);
  const projected = data.balanceCents - totals.confirmed - totals.estimated + income;
  const tiles: { key: "current" | "confirmed" | "estimated" | "income"; cents: number }[] = [
    { key: "current", cents: data.balanceCents },
    { key: "confirmed", cents: totals.confirmed },
    { key: "estimated", cents: totals.estimated },
  ];
  if (data.incomes.length) tiles.push({ key: "income", cents: income });
  const items = [
    ...data.commitments.map((item) => ({ ...item, inflow: false })),
    ...data.incomes.map((item) => ({ ...item, inflow: true })),
  ].sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id));
  const shown = filter === "all" ? items : items.filter(({ confidence }) => confidence === filter);

  function changeDate(day?: string) {
    setVisible(INITIAL_VISIBLE);
    startNavigation(() => router.replace(day ? `${ROUTE}?until=${encodeURIComponent(day)}` : ROUTE, { scroll: false }));
  }

  return (
    <div className={`${page} !max-w-5xl`}>
      <PageHeader title={t("title")} sub={t("description")}>
        <Link className={btn} href="/contas">
          {t("back")}
        </Link>
      </PageHeader>

      <section className={`${card} gap-5`} aria-labelledby="cash-projection-balance" aria-busy={pending}>
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 self-center">
            <h2 id="cash-projection-balance" className="text-sm text-muted">
              {t("projectedBalance", { date: date(data.endDay) })}
            </h2>
            {data.accountCount > 0 ? (
              <Money
                value={projected / 100}
                display
                size="clamp(24px, 7vw, 36px)"
                color={projected < 0 ? "var(--neg)" : "var(--text)"}
              />
            ) : (
              <p className="mt-2 text-sm text-muted">{t("noAccounts")}</p>
            )}
          </div>
          <div className="grid w-full min-w-0 gap-1.5 sm:w-auto">
            <label className="text-sm font-semibold" htmlFor="forecast-until">
              {t("until")}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <DatePicker
                id="forecast-until"
                value={data.endDay}
                min={data.today}
                max={data.latestDay}
                onChange={changeDate}
                disabled={pending}
                ariaLabel={t("until")}
              />
              {data.endSource === "manual" && (
                <button type="button" className={btn} onClick={() => changeDate()} disabled={pending}>
                  {t("reset")}
                </button>
              )}
            </div>
            <p className="text-xs text-muted">{t(`basis.${data.endSource}`)}</p>
          </div>
        </div>
        <dl className={`grid gap-2 ${data.incomes.length ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}>
          {tiles.map(({ key, cents }) => (
            <div key={key} className="min-w-0 rounded-field bg-surface-2 p-3">
              <dt className="text-xs text-muted">{t(`totals.${key}`)}</dt>
              <dd>
                {key === "current" && data.accountCount === 0 ? (
                  t("unavailable")
                ) : (
                  <Money value={cents / 100} size={17} />
                )}
              </dd>
            </div>
          ))}
        </dl>
        {data.accountCount > 0 && projected < 0 && <p className="text-sm font-medium text-neg">{t("negative")}</p>}
        {data.limitedCoverage && <p className="text-sm text-muted">{t("limitedCoverage")}</p>}
      </section>

      <section className={`${card} gap-3`} aria-labelledby="cash-projection-commitments" aria-busy={pending}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="cash-projection-commitments" className="font-semibold">
            {t("commitments")}
          </h2>
          {items.length > 0 && (
            <div className="flex flex-wrap gap-1" role="group" aria-label={t("filter")}>
              {(["all", "confirmed", "estimated"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`${btn} !h-8 px-3 aria-pressed:bg-accent-soft aria-pressed:text-accent-soft-text`}
                  aria-pressed={filter === key}
                  onClick={() => {
                    setFilter(key);
                    setVisible(INITIAL_VISIBLE);
                  }}
                >
                  {t(`filters.${key}`)}
                </button>
              ))}
            </div>
          )}
        </div>
        {shown.length === 0 ? (
          <p className="text-sm text-muted">{t("empty")}</p>
        ) : (
          <ul className="min-w-0 divide-y divide-border">
            {shown.slice(0, visible).map((commitment) => (
              <li key={commitment.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold wrap-anywhere">{commitment.label}</p>
                  <p className="text-xs text-muted">
                    {t(`kinds.${commitment.kind}`)} · <time dateTime={commitment.day}>{date(commitment.day)}</time>
                    {commitment.day < data.today && ` · ${t("pastDue")}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`${tag} ${commitment.confidence === "confirmed" ? "bg-pos-soft text-pos" : "bg-surface-2 text-muted"}`}
                  >
                    {t(`evidence.${commitment.confidence}`)}
                  </span>
                  <Money
                    value={(commitment.inflow ? commitment.amountCents : -commitment.amountCents) / 100}
                    size={16}
                    color={commitment.inflow ? "var(--pos)" : undefined}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
        {shown.length > visible && (
          <button className={`${btn} self-start`} type="button" onClick={() => setVisible(visible + INITIAL_VISIBLE)}>
            {t("more")}
          </button>
        )}
      </section>
    </div>
  );
}
