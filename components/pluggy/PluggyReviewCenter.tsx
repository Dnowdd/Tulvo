"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { PluggyCardReview } from "@/components/pluggy/PluggyCardReview";
import { BankBadge } from "@/components/ui/BankBadge";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/ToastProvider";
import { confirmPluggyTransfer } from "@/lib/actions/pluggy-review-center";
import type {
  PluggyReviewCenterData,
  PluggyReviewCenterLink,
  PluggyReviewCenterReason,
  PluggyReviewCenterTransfer,
} from "@/lib/pluggy/review-center";
import { btn, btnAccent, card, page } from "@/lib/ui";

const reasonOrder: PluggyReviewCenterReason[] = [
  "pairedTransfer",
  "invoicePayment",
  "possibleMatch",
  "ownTransfer",
  "possibleTransfer",
  "split",
  "initialBatch",
  "confirmation",
  "cardChange",
  "cardRefund",
  "cardConflict",
  "cardMissing",
  "cardPurchase",
];

const previewLimit = 5;

function ReviewDate({ day }: { day: string }) {
  const format = useFormatter();
  const t = useTranslations("pluggyReview");
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) ? (
    <time dateTime={day}>{format.dateTime(date, { dateStyle: "medium", timeZone: "UTC" })}</time>
  ) : (
    t("unknownDate")
  );
}

function TransferAccount({ account, label }: { account: PluggyReviewCenterTransfer["from"]; label: string }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5">
      <BankBadge bank={account.bank} size={34} />
      <div className="min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className="text-sm font-semibold wrap-anywhere">{account.name}</p>
        {account.bank !== account.name && <p className="text-xs wrap-anywhere text-muted">{account.bank}</p>}
      </div>
    </div>
  );
}

function TransferCard({ transfer, onConfirmed }: { transfer: PluggyReviewCenterTransfer; onConfirmed: () => void }) {
  const t = useTranslations("pluggyReview");
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (inFlight.current || confirmed) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await confirmPluggyTransfer({
        sourceLinkId: transfer.sourceLinkId,
        sourceExternalId: transfer.sourceExternalId,
        counterpartLinkId: transfer.counterpartLinkId,
        counterpartExternalId: transfer.counterpartExternalId,
        version: transfer.version,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setConfirmed(true);
      onConfirmed();
    } catch {
      setError(t("errors.unavailable"));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <li className={`${card} gap-3 !p-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm text-muted">
          <ReviewDate day={transfer.date} />
        </p>
        <Money value={transfer.amountCents / 100} size={20} />
      </div>
      <div className="flex flex-col gap-3 rounded-field bg-surface-2 p-3 sm:flex-row sm:items-center">
        <TransferAccount account={transfer.from} label={t("transfer.from")} />
        <span aria-hidden="true" className="ml-2 w-fit rotate-90 text-muted sm:ml-0 sm:rotate-0">
          <Icon name="chevron" size={16} />
        </span>
        <TransferAccount account={transfer.to} label={t("transfer.to")} />
      </div>
      <p className="text-xs leading-relaxed text-muted">{t("transfer.confirmHelp")}</p>
      {error && (
        <p role="alert" className="rounded-field bg-neg-soft p-2.5 text-sm text-neg">
          {error}
        </p>
      )}
      {confirmed ? (
        <p role="status" className="flex items-center gap-2 text-sm font-semibold text-pos">
          <Icon name="check" size={16} />
          {t("transfer.confirmed")}
        </p>
      ) : (
        <button
          type="button"
          className={`${btnAccent} min-h-10 self-start focus-visible:outline-2 focus-visible:outline-accent max-sm:w-full`}
          disabled={busy}
          onClick={() => void confirm()}
        >
          {t(busy ? "transfer.confirming" : "transfer.confirm")}
        </button>
      )}
    </li>
  );
}

function LinkedReview({
  source,
  reason,
  openCard,
}: {
  source: PluggyReviewCenterLink;
  reason: PluggyReviewCenterReason | null;
  openCard: (id: string) => void;
}) {
  const t = useTranslations("pluggyReview");
  const count = reason ? (source.reasons[reason] ?? 0) : source.count;
  const shownRows = source.rows.filter((row) => reason === null || row.reason === reason).slice(0, previewLimit);
  const remaining = count - shownRows.length;

  if (!count) return null;

  return (
    <li id={`pluggy-review-${source.id}`} className={`${card} scroll-mt-24 gap-3 !p-4`}>
      <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold wrap-anywhere">{source.name}</h3>
          <p className="mt-0.5 text-xs wrap-anywhere text-muted">
            {t(`source.${source.kind}`)}
            {source.providerName !== source.name && ` · ${source.providerName}`}
          </p>
        </div>
        {source.kind === "bank" ? (
          <Link
            href={{ pathname: "/extrato", query: { conta: source.accountId, importar: "1", pluggyReview: source.id } }}
            className={`${btn} min-h-10`}
            prefetch={false}
          >
            {t("source.reviewBank")}
            <Icon name="chevron" size={14} />
          </Link>
        ) : (
          <button type="button" className={`${btn} min-h-10`} onClick={() => openCard(source.id)}>
            {t("source.reviewCard")}
            <Icon name="chevron" size={14} />
          </button>
        )}
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {reasonOrder.map((candidate) => {
          const total = source.reasons[candidate] ?? 0;
          return total > 0 && (reason === null || candidate === reason) ? (
            <li
              key={candidate}
              className="flex items-baseline gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-xs text-muted"
            >
              <span>{t(`reason.${candidate}`)}</span>
              <span className="font-semibold text-text tabular-nums">{total}</span>
            </li>
          ) : null;
        })}
      </ul>
      {shownRows.length > 0 && (
        <details className="group border-t border-border pt-2">
          <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 rounded-field text-sm text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
            {t("source.preview")}
            <span aria-hidden="true" className="rotate-90 group-open:-rotate-90 motion-safe:transition-transform">
              <Icon name="chevron" size={14} />
            </span>
          </summary>
          <ul className="divide-y divide-border">
            {shownRows.map((row) => (
              <li key={row.externalId} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold wrap-anywhere">{row.description}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    <ReviewDate day={row.date} /> · {t(`reason.${row.reason}`)}
                  </p>
                </div>
                <Money value={row.amountCents / 100} size={14} />
              </li>
            ))}
          </ul>
          {remaining > 0 && <p className="mt-1 text-xs text-muted">{t("source.more", { count: remaining })}</p>}
        </details>
      )}
    </li>
  );
}

export function PluggyReviewCenter({ data, fromCards }: { data: PluggyReviewCenterData | null; fromCards: boolean }) {
  const t = useTranslations("pluggyReview");
  const historyText = useTranslations("pluggyHistory");
  const router = useRouter();
  const toast = useToast();
  const [cardReview, setCardReview] = useState<string | null>(null);
  const [selectedReason, setSelectedReason] = useState<PluggyReviewCenterReason | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const refresh = () => startRefresh(() => router.refresh());
  const reason = selectedReason && data?.totalsByReason[selectedReason] ? selectedReason : null;
  const showTransfers = Boolean(data?.transfers.length && (reason === null || reason === "pairedTransfer"));
  const links = data?.links.filter((source) => (reason === null ? source.count : source.reasons[reason])) ?? [];
  const countLabel = data?.total ? t("total", { count: data.total }) : undefined;

  return (
    <div className={`${page} !max-w-5xl`}>
      <PageHeader title={t("title")} sub={countLabel}>
        <Link href={fromCards ? "/cartoes" : "/contas"} className={btn}>
          <span aria-hidden="true" className="rotate-180">
            <Icon name="chevron" size={14} />
          </span>
          {historyText(fromCards ? "backToCards" : "backToAccounts")}
        </Link>
        <Link
          href={{ pathname: "/open-finance/history", query: fromCards ? { from: "cards" } : undefined }}
          className={btn}
        >
          {historyText("title")}
        </Link>
      </PageHeader>
      {!data ? (
        <section className={`${card} items-start gap-3`}>
          <p role="alert" className="text-sm text-neg">
            {t("errors.load")}
          </p>
          <button type="button" className={btn} disabled={refreshing} onClick={refresh}>
            {t(refreshing ? "refreshing" : "refresh")}
          </button>
        </section>
      ) : !data.enabled || data.total === 0 ? (
        <section className={`${card} gap-2`}>
          <h2 className="font-semibold">{t(data.enabled ? "empty.title" : "disabled.title")}</h2>
          <p className="text-sm text-muted">{t(data.enabled ? "empty.description" : "disabled.description")}</p>
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label={t("filterLabel")} className="flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={reason === null}
                onClick={() => setSelectedReason(null)}
                className={`${btn} !h-9 !px-3 !text-xs focus-visible:outline-2 focus-visible:outline-accent ${reason === null ? "!bg-accent-soft !text-accent-soft-text" : ""}`}
              >
                {t("all")}
              </button>
              {reasonOrder.map((candidate) => {
                const count = data.totalsByReason[candidate];
                if (!count) return null;
                return (
                  <button
                    key={candidate}
                    type="button"
                    aria-pressed={reason === candidate}
                    onClick={() => setSelectedReason(candidate)}
                    className={`${btn} !h-9 !px-3 !text-xs focus-visible:outline-2 focus-visible:outline-accent ${reason === candidate ? "!bg-accent-soft !text-accent-soft-text" : ""}`}
                  >
                    {t(`reason.${candidate}`)}
                    <span className="tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>
            <button type="button" className={`${btn} !h-9 !text-xs`} disabled={refreshing} onClick={refresh}>
              <Icon name="refresh" size={14} />
              {t(refreshing ? "refreshing" : "refresh")}
            </button>
          </div>
          {showTransfers && (
            <section className="grid gap-2.5" aria-label={t("transfer.title")}>
              <h2 className="text-sm font-bold text-text">{t("transfer.title")}</h2>
              <ul className="grid gap-2.5">
                {data.transfers.map((transfer) => (
                  <TransferCard
                    key={transfer.version}
                    transfer={transfer}
                    onConfirmed={() => {
                      toast(t("transfer.confirmed"));
                      refresh();
                    }}
                  />
                ))}
              </ul>
            </section>
          )}
          {!!links.length && (
            <section className="grid gap-2.5" aria-label={t("source.title")}>
              <h2 className="text-sm font-bold text-text">{t("source.title")}</h2>
              <ul className="grid gap-2.5">
                {links.map((source) => (
                  <LinkedReview key={source.id} source={source} reason={reason} openCard={setCardReview} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {cardReview && <PluggyCardReview key={cardReview} id={cardReview} onClose={() => setCardReview(null)} />}
    </div>
  );
}
