"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { LinkedSource } from "@/components/pluggy/PluggyLinkRow";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";

export function PluggyBalanceComparison({ item, configured }: { item: LinkedSource | undefined; configured: boolean }) {
  const t = useTranslations("accounts.balanceComparison");
  const linkText = useTranslations("pluggy.links");
  const format = useFormatter();
  if (!item) return null;
  const comparison = item.balanceComparison;
  const bank = comparison?.bank;
  const localDay = comparison?.local.day;
  const bankDate = bank?.updatedAt ?? bank?.day;
  const differenceCents = comparison?.status === "comparable" ? comparison.differenceCents : null;
  const scenario = differenceCents === null ? null : comparison?.scenario;
  const formatDay = (day: string) =>
    format.dateTime(new Date(`${day}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  const syncGuidance = !configured
    ? t("waitingForConnection", { action: linkText("reconnect") })
    : item.initialReview && item.pendingReview > 0
      ? t("waitingForInitialReview")
      : t("waitingForSync", { action: linkText("sync") });

  return (
    <details className="group mt-3 min-w-0 rounded-field border border-border">
      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-field px-3 py-2.5 text-sm font-semibold text-text hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        {t("title")}
        <span
          aria-hidden="true"
          className="shrink-0 rotate-90 text-muted group-open:-rotate-90 motion-safe:transition-transform"
        >
          <Icon name="chevron" size={14} />
        </span>
      </summary>
      <div className="grid gap-3 border-t border-border px-3 py-3 text-sm">
        {!comparison ? (
          <p className="text-muted">{syncGuidance}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-x-6 gap-y-3">
              <section className="min-w-32 flex-1">
                <h3 className="font-semibold">{t("bank")}</h3>
                <p className="mt-0.5 text-xs text-muted">
                  {bankDate ? (
                    <time dateTime={bankDate}>
                      {t("bankDataDate", {
                        date: bank?.updatedAt
                          ? format.dateTime(new Date(bank.updatedAt), { dateStyle: "medium", timeStyle: "short" })
                          : formatDay(bankDate),
                      })}
                    </time>
                  ) : (
                    t("unknownDate")
                  )}
                </p>
                <dl className="mt-2 grid gap-2">
                  <div>
                    <dt className="text-xs text-muted">{t("available")}</dt>
                    <dd className="mt-0.5">
                      {bank?.availableCents == null ? (
                        <span className="text-sm text-muted">{t("unavailable")}</span>
                      ) : (
                        <Money value={bank.availableCents / 100} size={17} />
                      )}
                    </dd>
                  </div>
                  {bank?.accountingCents != null && (
                    <div>
                      <dt className="text-xs text-muted">{t("accounting")}</dt>
                      <dd className="mt-0.5">
                        <Money value={bank.accountingCents / 100} size={14} />
                      </dd>
                    </div>
                  )}
                </dl>
              </section>
              <section className="min-w-32 flex-1">
                <h3 className="font-semibold">{t("tulvo")}</h3>
                <p className="mt-0.5 text-xs text-muted">
                  {localDay ? <time dateTime={localDay}>{formatDay(localDay)}</time> : t("unknownDate")}
                </p>
                <dl className="mt-2">
                  <dt className="text-xs text-muted">{t("localBalance")}</dt>
                  <dd className="mt-0.5">
                    <Money value={comparison.local.cents / 100} size={17} />
                  </dd>
                </dl>
              </section>
            </div>

            {differenceCents !== null ? (
              <div className="grid gap-2 border-t border-border pt-3">
                <dl>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <dt className="font-semibold text-text">{t("difference")}</dt>
                    <dd>
                      <Money value={differenceCents / 100} size={16} />
                    </dd>
                  </div>
                </dl>
                <p className="text-xs leading-relaxed text-muted">{t("differenceBasis")}</p>
                {scenario && (
                  <div className="mt-1 rounded-field bg-surface-2 p-3">
                    <h3 className="text-sm font-semibold">{t("scenarioTitle")}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      {t("scenarioHelp", { count: scenario.count })}
                    </p>
                    <dl className="mt-2 grid gap-1.5 text-xs">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                        <dt>{t("pendingEffect")}</dt>
                        <dd>
                          <Money value={scenario.netCents / 100} size={13} />
                        </dd>
                      </div>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-border pt-1.5">
                        <dt>{t("remainingDifference")}</dt>
                        <dd>
                          <Money value={scenario.remainingCents / 100} size={13} />
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-2 text-xs leading-relaxed text-muted">
                      {t(`scenarioDirection.${scenario.direction}`)}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <p className="border-t border-border pt-2.5 text-xs leading-relaxed text-muted">
                {comparison.status === "no_bank_balance" ? syncGuidance : t(`status.${comparison.status}`)}
              </p>
            )}
          </>
        )}
      </div>
    </details>
  );
}
