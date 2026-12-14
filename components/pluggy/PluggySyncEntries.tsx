"use client";

import Link from "next/link";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { PluggySyncRunDetailDto } from "@/lib/actions/pluggy-history";
import { parseDay } from "@/lib/dates";
import { btn, card, link } from "@/lib/ui";

const entryPageSize = 40;

export function PluggySyncEntries({
  entries,
  entryCount,
  entriesTruncated,
  bankAccountId,
  creditCardId,
}: Pick<PluggySyncRunDetailDto, "entries" | "entryCount" | "entriesTruncated" | "bankAccountId" | "creditCardId">) {
  const t = useTranslations("pluggyHistory");
  const format = useFormatter();
  const [limit, setLimit] = useState(entryPageSize);
  const shown = entries.slice(0, limit);

  return (
    <section className={`${card} !p-4 sm:!p-5`} aria-labelledby="sync-entries-title">
      <h2 id="sync-entries-title" className="font-semibold">
        {t("entriesTitle")}
      </h2>
      {entriesTruncated && (
        <p className="mt-2 text-sm text-muted">{t("entriesTruncated", { count: entries.length })}</p>
      )}
      {shown.length ? (
        <>
          <p className="mt-1 text-xs text-muted" aria-live="polite">
            {t("entriesShown", { shown: shown.length, total: entryCount })}
          </p>
          <ul id="sync-history-entries" className="mt-3 divide-y divide-border border-y border-border">
            {shown.map((entry, index) => {
              const destination = entry.id
                ? entry.kind === "bank" && bankAccountId
                  ? { pathname: "/extrato", query: { conta: bankAccountId, mes: entry.localDate?.slice(0, 7) } }
                  : entry.kind === "card" && creditCardId
                    ? { pathname: "/cartoes", hash: `cartao-${creditCardId}` }
                    : null
                : null;
              return (
                <li key={`${entry.kind}-${entry.id ?? index}-${index}`} className="grid gap-2 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <p className="min-w-0 flex-1 text-sm font-semibold wrap-anywhere text-text">{entry.description}</p>
                    <Money value={entry.amountCents / 100} size={14} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    <time dateTime={entry.date}>
                      {format.dateTime(parseDay(entry.date), { dateStyle: "medium", timeZone: "UTC" })}
                    </time>
                    <span
                      className={`rounded-full px-2 py-0.5 font-medium ${entry.status === "review" ? "bg-warn-soft text-text" : "bg-surface-2 text-muted"}`}
                    >
                      {t(`entryStatus.${entry.status}`)}
                    </span>
                    {destination && (
                      <Link href={destination} className={`${link} -ml-1.5`} prefetch={false}>
                        {t(entry.kind === "bank" ? "openAccountStatement" : "openCard")}
                        <Icon name="chevron" size={12} />
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {shown.length < entries.length && (
            <button
              type="button"
              className={`${btn} mt-3 self-start`}
              aria-controls="sync-history-entries"
              onClick={() => setLimit((value) => value + entryPageSize)}
            >
              {t("moreEntries")}
            </button>
          )}
        </>
      ) : (
        <p className="mt-1 text-sm text-muted">{t("noEntries")}</p>
      )}
    </section>
  );
}
