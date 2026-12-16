"use client";

import { useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { MerchantLogo } from "@/components/merchants/MerchantLogo";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { Locale } from "@/i18n/config";
import type { getSubscriptionRecurrences } from "@/lib/subscription-recurrence-data";
import { intervalLabel } from "@/lib/subscription-schedule";
import type { SubscriptionDTO } from "@/lib/subscriptions";
import { btn, card } from "@/lib/ui";

export type RecurrencesData = Awaited<ReturnType<typeof getSubscriptionRecurrences>>;
export type SubscriptionSuggestion = RecurrencesData["suggestions"][number];

const INITIAL_VISIBLE = 4;

export function SubscriptionRecurrences({
  data,
  subscriptions,
  onReview,
  onReviewPrice,
}: {
  data: RecurrencesData;
  subscriptions: SubscriptionDTO[];
  onReview: (suggestion: SubscriptionSuggestion) => void;
  onReviewPrice: (id: string, cents: number) => void;
}) {
  const t = useTranslations("subscriptions.recurrence");
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const [visible, setVisible] = useState(INITIAL_VISIBLE);
  const subscriptionsById = new Map(subscriptions.map((item) => [item.id, item]));
  const changes = data.priceChanges.flatMap((change) => {
    const subscription = subscriptionsById.get(change.subscriptionId);
    return subscription ? [{ ...change, subscription }] : [];
  });
  const date = (day: string) => format.dateTime(new Date(day), { dateStyle: "medium", timeZone: "UTC" });
  const money = (cents: number) => format.number(cents / 100, { style: "currency", currency: "BRL" });

  if (!data.suggestions.length && !changes.length) return null;

  return (
    <section className={`${card} gap-4`} aria-labelledby="recurrence-heading">
      <div>
        <h2 id="recurrence-heading" className="font-semibold">
          {t("title")}
        </h2>
        <p className="mt-1 text-sm text-muted">{t("description")}</p>
      </div>
      {changes.length > 0 && (
        <div className="grid min-w-0 gap-2">
          <h3 className="text-sm font-semibold">{t("priceChanges")}</h3>
          <ul className="grid min-w-0 gap-2">
            {changes.map(({ subscription, amountCents, day }) => (
              <li
                key={subscription.id}
                className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-field border border-border px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold wrap-anywhere">{subscription.name}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {t("priceCompared", {
                      previous: money(Math.round(subscription.amount * 100)),
                      observed: money(amountCents),
                      date: date(day),
                    })}
                  </p>
                </div>
                <button type="button" className={btn} onClick={() => onReviewPrice(subscription.id, amountCents)}>
                  {t("reviewPrice")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.suggestions.length > 0 && (
        <ul className="grid min-w-0 gap-2 md:grid-cols-2">
          {data.suggestions.slice(0, visible).map((suggestion) => (
            <li key={suggestion.id} className="grid min-w-0 content-start gap-3 rounded-field border border-border p-3">
              <div className="flex min-w-0 items-start gap-2.5">
                {suggestion.merchant ? (
                  <span className="shrink-0">
                    <MerchantLogo merchant={suggestion.merchant} size={36} />
                  </span>
                ) : (
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-soft-text"
                    aria-hidden="true"
                  >
                    <Icon name="repeat" size={17} />
                  </span>
                )}
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold wrap-anywhere">{suggestion.name}</h3>
                  <p className="text-xs wrap-anywhere text-muted">
                    {suggestion.sourceName} · {intervalLabel(suggestion.intervalUnit, suggestion.intervalCount, locale)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-muted">{t("latestAmount")}</p>
                  <Money value={suggestion.amountCents / 100} size={17} />
                  {suggestion.previousAmountCents !== null && (
                    <p className="text-xs text-muted">
                      {t("previousAmount", { value: money(suggestion.previousAmountCents) })}
                    </p>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted">{t("estimatedNext")}</p>
                  <time className="text-sm font-semibold" dateTime={suggestion.estimatedNextDay}>
                    {date(suggestion.estimatedNextDay)}
                  </time>
                </div>
              </div>
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                <details className="min-w-0 flex-1">
                  <summary className="cursor-pointer py-2 text-sm text-muted">
                    {t("evidence", { count: suggestion.charges.length })}
                  </summary>
                  <ul className="mt-1 max-h-40 divide-y divide-border overflow-y-auto">
                    {[...suggestion.charges]
                      .sort((a, b) => b.day.localeCompare(a.day))
                      .map(({ day, amountCents }, index) => (
                        <li
                          key={`${day}-${index}`}
                          className="flex flex-wrap justify-between gap-2 py-2 text-xs text-muted"
                        >
                          <time dateTime={day}>{date(day)}</time>
                          <span>{money(amountCents)}</span>
                        </li>
                      ))}
                  </ul>
                </details>
                <button
                  type="button"
                  className={btn}
                  onClick={() => onReview(suggestion)}
                  aria-label={t("reviewNamed", { name: suggestion.name })}
                >
                  {t("review")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {data.suggestions.length > visible && (
        <button type="button" className={`${btn} self-start`} onClick={() => setVisible(visible + INITIAL_VISIBLE)}>
          {t("more")}
        </button>
      )}
    </section>
  );
}
