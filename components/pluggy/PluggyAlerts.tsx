"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { PluggyAlertsData } from "@/lib/pluggy/alerts";
import { btn, card, link } from "@/lib/ui";

export type PluggyAlertsResult = { ok: true; data: PluggyAlertsData } | { ok: false; error: string };

type Group = keyof PluggyAlertsData;
const icons = { consents: "plug", balances: "wallet", bills: "card", reviews: "list" } satisfies Record<
  Group,
  IconName
>;
const groupOrder = ["consents", "bills", "balances", "reviews"] as const;

function AlertRow({ name, detail, href, action }: { name: string; detail: ReactNode; href: string; action: string }) {
  const t = useTranslations("pluggyConnections.alerts");

  return (
    <li className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-sm font-medium wrap-anywhere">{name}</p>
        <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-muted">{detail}</div>
      </div>
      <Link
        href={href}
        className={`${link} min-h-9 bg-surface-2 px-3 focus-visible:outline-2 focus-visible:outline-accent`}
        aria-label={t("actionAria", { action, name })}
      >
        {action}
        <Icon name="chevron" size={14} />
      </Link>
    </li>
  );
}

function AlertGroup({
  group,
  count,
  defaultOpen,
  children,
}: {
  group: Group;
  count: number;
  defaultOpen: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("pluggyConnections.alerts");
  if (!count) return null;

  return (
    <details open={defaultOpen && count <= 4} className="group min-w-0 rounded-field border border-border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-field px-3 py-2 text-sm font-semibold hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="grid size-7 shrink-0 place-items-center rounded-full bg-warn-soft text-text"
          >
            <Icon name={icons[group]} size={15} />
          </span>
          <span className="min-w-0">{t(`group.${group}`)}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted" aria-hidden="true">
            {count}
          </span>
          <span className="sr-only">{t("alertCount", { count })}</span>
          <span
            aria-hidden="true"
            className="rotate-90 text-muted group-open:-rotate-90 motion-safe:transition-transform"
          >
            <Icon name="chevron" size={14} />
          </span>
        </span>
      </summary>
      <ul className="divide-y divide-border border-t border-border px-3">{children}</ul>
    </details>
  );
}

export function PluggyAlerts({
  result,
  retryBlocked,
  onRetry,
}: {
  result: PluggyAlertsResult;
  retryBlocked: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations("pluggyConnections.alerts");
  const connections = useTranslations("pluggyConnections");
  const format = useFormatter();
  const dateLabel = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });

  if (!result.ok) {
    return (
      <section className={`${card} items-start gap-2`}>
        <h2 className="font-semibold">{t("title")}</h2>
        <p role="alert" className="text-sm text-neg">
          {result.error}
        </p>
        <button type="button" className={btn} disabled={retryBlocked} onClick={onRetry}>
          {connections("retry")}
        </button>
      </section>
    );
  }

  const { consents, bills, balances, reviews } = result.data;
  const firstGroup = groupOrder.find((group) => result.data[group].length);
  const total = consents.length + bills.length + balances.length + reviews.length;

  return (
    <section className={`${card} min-w-0 gap-3 !p-4 sm:!p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t("title")}</h2>
        {total > 0 && <span className="text-xs font-semibold text-muted">{t("alertCount", { count: total })}</span>}
      </div>
      {total === 0 && <p className="text-sm text-muted">{t("empty")}</p>}
      <AlertGroup group="consents" count={consents.length} defaultOpen={firstGroup === "consents"}>
        {consents.map(({ itemId, institution, state, expiresAt, daysRemaining, href }) => (
          <AlertRow
            key={itemId}
            name={institution ?? connections("unknownInstitution")}
            detail={
              <>
                <span>
                  {state === "expiring" && daysRemaining !== null
                    ? connections("renewal.expiring", { days: daysRemaining })
                    : connections("status.reconnect")}
                </span>
                {expiresAt && (
                  <time dateTime={expiresAt}>
                    {t("consentDate", {
                      date: format.dateTime(new Date(expiresAt), {
                        dateStyle: "medium",
                        timeZone: "America/Sao_Paulo",
                      }),
                    })}
                  </time>
                )}
              </>
            }
            href={href}
            action={t("viewConnection")}
          />
        ))}
      </AlertGroup>
      <AlertGroup group="bills" count={bills.length} defaultOpen={firstGroup === "bills"}>
        {bills.map(({ id, linkId, name, dueDay, totalCents, href }) => (
          <AlertRow
            key={`${linkId}-${id}`}
            name={name}
            detail={
              <>
                <time dateTime={dueDay}>{t("billDue", { date: dateLabel(dueDay) })}</time>
                <span className="inline-flex items-baseline gap-1">
                  {t("billTotal")} <Money value={totalCents / 100} size={13} />
                </span>
              </>
            }
            href={href}
            action={t("viewBill")}
          />
        ))}
      </AlertGroup>
      <AlertGroup group="balances" count={balances.length} defaultOpen={firstGroup === "balances"}>
        {balances.map(({ linkId, name, amountCents, href }) => (
          <AlertRow
            key={linkId}
            name={name}
            detail={
              <span className="inline-flex items-baseline gap-1">
                {t("balanceDifference")} <Money value={amountCents / 100} size={13} />
              </span>
            }
            href={href}
            action={t("viewBalance")}
          />
        ))}
      </AlertGroup>
      <AlertGroup group="reviews" count={reviews.length} defaultOpen={firstGroup === "reviews"}>
        {reviews.map(({ linkId, name, kind, count, oldestDay, href }) => (
          <AlertRow
            key={linkId}
            name={name}
            detail={
              <>
                <span>{connections(`product.${kind}`)}</span>
                <span>{t("reviewCount", { count })}</span>
                <time dateTime={oldestDay}>{t("reviewOldest", { date: dateLabel(oldestDay) })}</time>
              </>
            }
            href={href}
            action={t("reviewNow")}
          />
        ))}
      </AlertGroup>
    </section>
  );
}
