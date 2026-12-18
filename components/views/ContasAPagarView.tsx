"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ConfirmBillModal } from "@/components/contas-a-pagar/ConfirmBillModal";
import { RecurringModal, type BillAccount, type BillCategory } from "@/components/contas-a-pagar/RecurringModal";
import { MerchantLogo } from "@/components/merchants/MerchantLogo";
import { AddBtn } from "@/components/ui/AddBtn";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { useToast } from "@/components/ui/ToastProvider";
import type { Locale } from "@/i18n/config";
import { skipBill } from "@/lib/actions/recurring";
import type { BillOccurrenceDTO, BillsData, RecurringEntryDTO } from "@/lib/bills";
import { hueColor } from "@/lib/colors";
import { fmt } from "@/lib/format";
import type { BillBucket } from "@/lib/recurrence-math";
import { relativeDays, shortDate, shortMonth } from "@/lib/subscription-schedule";
import { card, emptyIc, iconBtn, page, statGrid, tag } from "@/lib/ui";

type ModalState =
  { type: "new" } | { type: "edit"; entry: RecurringEntryDTO } | { type: "confirm"; bill: BillOccurrenceDTO } | null;

interface ContasAPagarViewProps {
  data: BillsData;
  horizonDays: number;
  accounts: BillAccount[];
  categories: BillCategory[];
}

const BUCKETS: BillBucket[] = ["overdue", "today", "week", "later"];
const smallBtn =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[12.5px] font-semibold transition-[background,filter,transform] duration-200 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-55";

function BillIcon({ bill }: { bill: Pick<BillOccurrenceDTO, "merchant" | "kind" | "categoryHue"> }) {
  if (bill.merchant) return <MerchantLogo merchant={bill.merchant} size={36} />;
  return (
    <span
      className={`flex size-9 flex-none items-center justify-center rounded-full ${bill.kind === "ENTRADA" ? "bg-pos-soft text-pos" : "bg-surface-2 text-muted"}`}
    >
      <Icon
        name={bill.kind === "ENTRADA" ? "arrow-down" : bill.kind === "MOVIMENTACAO" ? "transfer" : "calendar"}
        size={16}
      />
    </span>
  );
}

function DateBadge({ date, tone, locale }: { date: string; tone: BillBucket; locale: Locale }) {
  const tones: Record<BillBucket, string> = {
    overdue: "bg-neg-soft text-neg",
    today: "bg-accent text-accent-text",
    week: "bg-accent-soft text-accent-soft-text",
    later: "bg-surface-2 text-muted",
  };
  return (
    <span
      className={`flex size-11 flex-none flex-col items-center justify-center rounded-[14px] leading-none ${tones[tone]}`}
    >
      <span className="text-[16px] font-bold tabular-nums">{Number(date.slice(8, 10))}</span>
      <span className="mt-0.5 text-[10.5px] font-semibold uppercase">{shortMonth(date, locale)}</span>
    </span>
  );
}

export function ContasAPagarView({ data, horizonDays, accounts, categories }: ContasAPagarViewProps) {
  const router = useRouter();
  const toast = useToast();
  const locale = useLocale() as Locale;
  const t = useTranslations("bills.view");
  const tc = useTranslations("bills.confirm");
  const [modal, setModal] = useState<ModalState>(null);
  const [skipping, setSkipping] = useState<string | null>(null);
  const { totals, occurrences, entries } = data;
  const all = BUCKETS.map((bucket) => totals[bucket]);
  const horizonPay = all.reduce((sum, item) => sum + item.pay, 0);
  const horizonReceive = all.reduce((sum, item) => sum + item.receive, 0);
  const horizonNet = horizonReceive - horizonPay;

  const ruleLabel = (entry: RecurringEntryDTO) => {
    const base =
      entry.frequency === "WEEK"
        ? t("rule.WEEK", {
            weekday: new Date(Date.UTC(2026, 0, 4 + entry.anchorDay)).toLocaleDateString(locale, {
              weekday: "long",
              timeZone: "UTC",
            }),
          })
        : entry.frequency === "YEAR"
          ? t("rule.YEAR", { date: shortDate(entry.startDate, locale) })
          : t("rule.MONTH", { day: entry.anchorDay });
    if (entry.endDate) return `${base} · ${t("rule.until", { date: shortDate(entry.endDate, locale) })}`;
    if (entry.maxOccurrences) return `${base} · ${t("rule.times", { count: entry.maxOccurrences })}`;
    return base;
  };

  const skip = async (bill: BillOccurrenceDTO) => {
    setSkipping(bill.key);
    try {
      await skipBill(bill.entryId, bill.date);
      toast(tc("skipped"));
      router.refresh();
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : t("row.skip"));
    } finally {
      setSkipping(null);
    }
  };

  const entryById = new Map(entries.map((entry) => [entry.id, entry]));

  return (
    <>
      <div className={page}>
        <PageHeader title={t("title")} sub={t("subtitle")}>
          <AddBtn onClick={() => setModal({ type: "new" })}>{t("newEntry")}</AddBtn>
        </PageHeader>

        {entries.length === 0 ? (
          <section className={card}>
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <div className={emptyIc}>
                <Icon name="calendar" size={26} sw={1.8} />
              </div>
              <span className="text-base font-semibold text-text">{t("empty.title")}</span>
              <span className="max-w-100 text-[13px] leading-relaxed text-muted">{t("empty.description")}</span>
              <button
                className="mt-1 flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text transition hover:brightness-[1.07] active:scale-[0.97]"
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
              <Stat label={t("stats.overdue")} span={4} foot={t("stats.overdueFoot", { count: totals.overdue.count })}>
                <Money
                  value={totals.overdue.pay}
                  size={30}
                  weight={450}
                  display
                  color={totals.overdue.pay > 0 ? "var(--neg)" : "var(--text)"}
                />
              </Stat>
              <Stat
                label={t("stats.week")}
                span={4}
                foot={t("stats.weekFoot", {
                  amount: fmt(totals.overdue.receive + totals.today.receive + totals.week.receive),
                })}
              >
                <Money value={totals.today.pay + totals.week.pay} size={30} weight={450} display />
              </Stat>
              <Stat
                label={t("stats.horizon", { days: horizonDays })}
                span={4}
                foot={t("stats.horizonFoot", { pay: fmt(horizonPay), receive: fmt(horizonReceive) })}
              >
                <Money
                  value={horizonNet}
                  size={30}
                  weight={450}
                  display
                  color={horizonNet < 0 ? "var(--neg)" : "var(--pos)"}
                />
              </Stat>
            </div>

            <div className="grid grid-cols-12 items-start gap-3 md:gap-(--gap)">
              <div className="col-span-12 flex min-w-0 flex-col gap-3 md:gap-(--gap) xl:col-span-8">
                {occurrences.length === 0 && (
                  <section className={card}>
                    <div className="flex flex-col items-center gap-3 py-10 text-center">
                      <div className={emptyIc}>
                        <Icon name="check" size={24} sw={2} />
                      </div>
                      <span className="text-[14.5px] font-semibold text-text">
                        {t("nothingDue", { days: horizonDays })}
                      </span>
                    </div>
                  </section>
                )}
                {BUCKETS.map((bucket) => {
                  const items = occurrences.filter((item) => item.bucket === bucket);
                  if (!items.length) return null;
                  const total = totals[bucket];
                  return (
                    <section className={card} key={bucket} aria-labelledby={`bills-${bucket}`}>
                      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <h2
                          id={`bills-${bucket}`}
                          className={`flex items-center gap-2 text-[15px] font-semibold ${bucket === "overdue" ? "text-neg" : "text-text"}`}
                        >
                          {t(`sections.${bucket}`)}
                          <span className={`${tag} bg-surface-2 text-muted`}>{items.length}</span>
                        </h2>
                        <span className="text-[12.5px] text-muted tabular-nums">
                          {[
                            total.pay > 0 && t("totalPay", { amount: fmt(total.pay) }),
                            total.receive > 0 && t("totalReceive", { amount: fmt(total.receive) }),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                      <ul className="flex flex-col">
                        {items.map((bill) => {
                          const entry = entryById.get(bill.entryId);
                          const receiving = bill.kind === "ENTRADA";
                          const moving = bill.kind === "MOVIMENTACAO";
                          const meta = [
                            bucket === "overdue"
                              ? t("row.daysOverdue", { days: -bill.daysUntil })
                              : relativeDays(bill.daysUntil, locale),
                            moving
                              ? t("row.route", { from: bill.accountName, to: bill.toAccountName ?? "" })
                              : bill.accountName,
                            bill.categoryName,
                          ].filter(Boolean);
                          return (
                            <li
                              key={bill.key}
                              className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border/70 py-3 first:border-t-0"
                            >
                              <DateBadge date={bill.date} tone={bucket} locale={locale} />
                              {bill.merchant && <MerchantLogo merchant={bill.merchant} size={36} />}
                              <div className="min-w-0 flex-1 basis-40">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="truncate text-[14px] font-semibold text-text">
                                    {bill.description}
                                  </span>
                                  {moving && (
                                    <span className={`${tag} bg-surface-2 text-muted`}>{t("row.transfer")}</span>
                                  )}
                                  {bill.mode === "AUTO" && (
                                    <span
                                      className={`${tag} bg-accent-soft text-accent-soft-text`}
                                      title={t("row.autoHint")}
                                    >
                                      {t("row.auto")}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 flex min-w-0 items-center gap-1.5 truncate text-[12.5px] text-muted">
                                  {bill.categoryHue != null && (
                                    <span
                                      aria-hidden="true"
                                      className="size-2 flex-none rounded-full"
                                      style={{ background: hueColor(bill.categoryHue) }}
                                    />
                                  )}
                                  <span className="truncate">{meta.join(" · ")}</span>
                                </div>
                              </div>
                              <Money
                                value={receiving || moving ? bill.amount : -bill.amount}
                                size={15}
                                weight={650}
                                color={receiving ? "var(--pos)" : "var(--text)"}
                              />
                              <div className="flex w-full items-center justify-end gap-1.5 sm:w-auto">
                                <button
                                  type="button"
                                  className={`${smallBtn} bg-surface-2 text-muted hover:bg-surface-hover hover:text-text`}
                                  onClick={() => skip(bill)}
                                  disabled={skipping === bill.key}
                                  aria-label={t("row.skipNamed", {
                                    name: bill.description,
                                    date: shortDate(bill.date, locale),
                                  })}
                                >
                                  {t("row.skip")}
                                </button>
                                <button
                                  type="button"
                                  className={`${smallBtn} bg-accent text-accent-text hover:brightness-110`}
                                  onClick={() => setModal({ type: "confirm", bill })}
                                >
                                  <Icon name="check" size={14} sw={2.2} />
                                  {t("row.confirm")}
                                </button>
                                {entry && (
                                  <button
                                    type="button"
                                    className={`${iconBtn} size-8`}
                                    onClick={() => setModal({ type: "edit", entry })}
                                    title={t("row.editSeries")}
                                    aria-label={t("series.edit", { name: bill.description })}
                                  >
                                    <Icon name="edit" size={14} />
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  );
                })}
              </div>

              <section className={`${card} col-span-12 xl:col-span-4`} aria-labelledby="bills-series">
                <h2 id="bills-series" className="mb-2 text-[15px] font-semibold text-text">
                  {t("series.title")}
                </h2>
                <ul className="flex flex-col">
                  {entries.map((entry) => (
                    <li key={entry.id} className="border-t border-border/70 first:border-t-0">
                      <button
                        type="button"
                        className="-mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-[14px] px-2 py-2.5 text-left transition-colors hover:bg-surface-2"
                        onClick={() => setModal({ type: "edit", entry })}
                        aria-label={t("series.edit", { name: entry.description })}
                      >
                        <BillIcon bill={entry} />
                        <span className="min-w-0 flex-1">
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              className={`truncate text-[13.5px] font-semibold ${entry.ended ? "text-muted" : "text-text"}`}
                            >
                              {entry.description}
                            </span>
                            {entry.ended && (
                              <span className={`${tag} bg-surface-2 text-faint`}>{t("series.ended")}</span>
                            )}
                          </span>
                          {entry.kind === "MOVIMENTACAO" && (
                            <span className="block truncate text-[12px] text-muted">
                              {t("row.route", { from: entry.accountName, to: entry.toAccountName ?? "" })}
                            </span>
                          )}
                          <span className="block truncate text-[12px] text-muted">{ruleLabel(entry)}</span>
                          <span className="block truncate text-[12px] text-faint">
                            {entry.nextDate
                              ? t("series.next", { date: shortDate(entry.nextDate, locale) })
                              : entry.ended
                                ? t("series.posted", { count: entry.postedCount })
                                : t("series.none")}
                          </span>
                        </span>
                        <Money
                          value={entry.kind === "SAIDA" ? -entry.amount : entry.amount}
                          size={13.5}
                          weight={650}
                          color={entry.kind === "ENTRADA" ? "var(--pos)" : "var(--text)"}
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </>
        )}
      </div>
      {(modal?.type === "new" || modal?.type === "edit") && (
        <RecurringModal
          entry={modal.type === "edit" ? modal.entry : null}
          accounts={accounts}
          categories={categories}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === "confirm" && <ConfirmBillModal bill={modal.bill} onClose={() => setModal(null)} />}
    </>
  );
}
