"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { PluggyCardSnapshot } from "@/lib/pluggy/card-details";
import { link } from "@/lib/ui";

export function PluggyCardDetails({ cardId, snapshot }: { cardId: string; snapshot: PluggyCardSnapshot | null }) {
  const t = useTranslations("cards.pluggy");
  const tInvoices = useTranslations("pluggyInvoices");
  const format = useFormatter();
  const formatDay = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });
  const formatStamp = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeStyle: "short" });
  const account = snapshot?.account;
  const bills = snapshot?.bills;
  const details = account?.data;
  const metrics = [
    { label: t("network"), value: details?.network },
    {
      label: t("availableLimit"),
      value: details?.availableCreditLimit == null ? null : <Money value={details.availableCreditLimit} size={16} />,
    },
    {
      label: t("totalLimit"),
      value: details?.creditLimit == null ? null : <Money value={details.creditLimit} size={16} />,
    },
    { label: t("closingDate"), value: details?.closingDate ? formatDay(details.closingDate) : null },
    { label: t("dueDate"), value: details?.dueDate ? formatDay(details.dueDate) : null },
  ];

  return (
    <section className="mt-4 min-w-0 rounded-field border border-border px-4 py-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-text">{t("title")}</h3>
          {account?.updatedAt && details && (
            <p className="mt-0.5 text-xs text-muted">{t("accountUpdated", { date: formatStamp(account.updatedAt) })}</p>
          )}
        </div>
        <Link
          href={{ pathname: "/open-finance/invoices", query: { card: cardId } }}
          className={`${link} min-h-9 bg-surface-2 px-3 focus-visible:outline-2 focus-visible:outline-accent`}
        >
          <Icon name="list" size={14} />
          {tInvoices("open")}
        </Link>
      </div>

      {!snapshot ? (
        <p className="mt-1 text-sm text-muted">{t("waitingForSync")}</p>
      ) : (
        <>
          {details ? (
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-8">
              {metrics.map(({ label, value }) =>
                value == null ? null : (
                  <div key={label} className="min-w-0">
                    <dt className="text-xs text-muted">{label}</dt>
                    <dd className="mt-0.5 text-sm font-semibold wrap-anywhere text-text">{value}</dd>
                  </div>
                ),
              )}
            </dl>
          ) : null}
          {account?.status === "error" && (
            <p className="mt-2 text-xs text-muted">{t(details ? "accountStale" : "accountError")}</p>
          )}
          {account?.status === "unavailable" && (
            <p className="mt-2 text-xs text-muted">{t(details ? "accountStale" : "accountUnavailable")}</p>
          )}
          {bills?.data?.length ? (
            <details className="group mt-3 border-t border-border">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md pt-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
                <span>{t("bills", { count: bills.data.length })}</span>
                <span
                  aria-hidden="true"
                  className="shrink-0 rotate-90 text-muted group-open:-rotate-90 motion-safe:transition-transform"
                >
                  <Icon name="chevron" size={14} />
                </span>
              </summary>
              {bills.updatedAt && (
                <p className="mt-1 text-xs text-muted">{t("billsChecked", { date: formatStamp(bills.updatedAt) })}</p>
              )}
              <ul className="mt-2 divide-y divide-border">
                {bills.data.map((bill) => (
                  <li key={bill.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text">
                        {t("billDue", { date: formatDay(bill.dueDate) })}
                      </p>
                      {bill.closingDate && (
                        <p className="text-xs text-muted">{t("billClosed", { date: formatDay(bill.closingDate) })}</p>
                      )}
                    </div>
                    <div className="ml-auto flex flex-col items-end gap-1">
                      <Money value={bill.total} size={15} />
                      {bill.minimumPayment != null && (
                        <span className="text-xs text-muted">
                          {t("billMinimum")} <Money value={bill.minimumPayment} size={12} />
                        </span>
                      )}
                      <Link
                        href={{ pathname: "/open-finance/invoices", query: { card: cardId, bill: bill.id } }}
                        className={`${link} min-h-9 focus-visible:outline-2 focus-visible:outline-accent`}
                        aria-label={tInvoices("openBill", { date: formatDay(bill.dueDate) })}
                      >
                        {tInvoices("compare")}
                        <Icon name="chevron" size={14} />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {bills?.status === "available" && !bills.data?.length && (
            <p className="mt-2 text-xs text-muted">{t("noBills")}</p>
          )}
          {bills?.status === "unavailable" && (
            <p className="mt-2 text-xs text-muted">{t(bills.data?.length ? "billsStale" : "billsUnavailable")}</p>
          )}
          {bills?.status === "error" && (
            <p className="mt-2 text-xs text-muted">{t(bills.data?.length ? "billsStale" : "billsError")}</p>
          )}
        </>
      )}
    </section>
  );
}
