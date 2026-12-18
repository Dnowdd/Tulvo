"use client";

import { useEffect, useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { PluggyCardAdjustmentReview } from "@/components/pluggy/PluggyCardAdjustmentReview";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/ToastProvider";
import { refreshPluggyInvoiceData } from "@/lib/actions/pluggy-invoice-data";
import type { loadPluggyInvoiceReconciliation } from "@/lib/actions/pluggy-invoices";
import { money2 } from "@/lib/format";
import { btn, btnAccent, card, page } from "@/lib/ui";

type Result = Awaited<ReturnType<typeof loadPluggyInvoiceReconciliation>>;
type Comparison = NonNullable<Extract<Result, { ok: true }>["data"]["selected"]>;
type InstallmentData = Extract<Result, { ok: true }>["data"]["installments"];
type PendingData = Extract<Result, { ok: true }>["data"]["pendingPurchases"];
type Line = Comparison["lines"][number];

const lineColors: Record<Line["status"], string> = {
  linked: "bg-pos-soft text-pos",
  differentAmount: "bg-warn-soft text-text",
  missingLocal: "bg-neg-soft text-neg",
  possibleMatch: "bg-warn-soft text-text",
  ambiguous: "bg-warn-soft text-text",
  unverified: "bg-surface-2 text-muted",
  adjustment: "bg-surface-2 text-muted",
  ignored: "bg-surface-2 text-muted",
};

function Amount({ cents, large = false }: { cents: number | null; large?: boolean }) {
  const t = useTranslations("pluggyInvoices");
  return cents === null ? (
    <span className="text-sm font-medium text-muted">{t("metrics.unavailable")}</span>
  ) : (
    <Money value={cents / 100} size={large ? 25 : 15} display={large} animate={false} />
  );
}

function LineGroup({
  group,
  lines,
  open = false,
  onAdjustment,
}: {
  group: "unresolved" | "matched" | "other";
  lines: Line[];
  open?: boolean;
  onAdjustment?: (externalId: string) => void;
}) {
  const t = useTranslations("pluggyInvoices.lines");
  const adjust = useTranslations("pluggyInvoices.adjustments");
  const origins = useTranslations("pluggyInvoices.origins");
  const format = useFormatter();
  if (!lines.length) return null;

  return (
    <details open={open} className="group min-w-0 rounded-field border border-border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-field px-3 py-2 text-sm font-semibold hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        <span>{t(group, { count: lines.length })}</span>
        <span
          aria-hidden="true"
          className="shrink-0 rotate-90 text-muted group-open:-rotate-90 motion-safe:transition-transform"
        >
          <Icon name="chevron" size={14} />
        </span>
      </summary>
      <ul className="divide-y divide-border border-t border-border px-3">
        {lines.map((line) => (
          <li key={line.id} className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              <p className="text-sm font-semibold wrap-anywhere">{line.description}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                <time dateTime={line.day}>
                  {format.dateTime(new Date(line.day), { dateStyle: "medium", timeZone: "UTC" })}
                </time>
                <span className={`rounded-full px-2 py-0.5 font-medium ${lineColors[line.status]}`}>
                  {t(`status.${line.status}`)}
                </span>
                {line.cardLast4 && <span>{origins("last4", { last4: line.cardLast4 })}</span>}
              </p>
              {line.status === "adjustment" && line.sourceExternalId && onAdjustment && (
                <button
                  type="button"
                  className={`${btn} mt-2 !h-8 !px-2.5 !text-xs`}
                  onClick={() => onAdjustment(line.sourceExternalId!)}
                >
                  {adjust(line.adjustmentKind === "refund" ? "openRefund" : "openFee")}
                </button>
              )}
            </div>
            <dl className="flex min-w-0 flex-wrap gap-x-4 gap-y-2 text-xs sm:justify-end">
              <div>
                <dt className="text-muted">{t("provider")}</dt>
                <dd className="mt-0.5">
                  <Amount cents={line.amountCents} />
                </dd>
              </div>
              {line.local && (
                <div className="min-w-0">
                  <dt className="text-muted">{t(line.status === "possibleMatch" ? "candidate" : "local")}</dt>
                  <dd className="mt-0.5">
                    <Amount cents={line.local.amountCents} />
                  </dd>
                  {line.local.description !== line.description && (
                    <dd className="mt-0.5 max-w-32 wrap-anywhere text-muted">{line.local.description}</dd>
                  )}
                </div>
              )}
              {line.differenceCents !== null && line.differenceCents !== 0 && (
                <div>
                  <dt className="text-muted">{t("difference")}</dt>
                  <dd className="mt-0.5">
                    <Amount cents={line.differenceCents} />
                  </dd>
                </div>
              )}
            </dl>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Metrics({ selected }: { selected: Comparison }) {
  const t = useTranslations("pluggyInvoices.metrics");
  return (
    <dl className="grid min-w-0 gap-3 md:grid-cols-3">
      <div className={`${card} gap-1.5`}>
        <dt className="text-sm font-semibold">{t("official")}</dt>
        <dd>
          <Amount cents={selected.bill.totalCents} large />
        </dd>
        {selected.providerLineTotalCents !== null && (
          <dd className="flex flex-wrap items-baseline gap-x-1.5 text-xs text-muted">
            {t("providerLines")} <Amount cents={selected.providerLineTotalCents} />
          </dd>
        )}
      </div>
      <div className={`${card} gap-1.5`}>
        <dt className="text-sm font-semibold">{t("linked")}</dt>
        <dd>
          <Amount cents={selected.linkedLocalCents} large />
        </dd>
      </div>
      <div className={`${card} gap-1.5`}>
        <dt className="text-sm font-semibold">{t("difference")}</dt>
        <dd>
          <Amount cents={selected.linkedDifferenceCents} large />
        </dd>
        <dd className="text-xs text-muted">{t("differenceHelp")}</dd>
      </div>
    </dl>
  );
}

function Fact({ label, cents }: { label: string; cents: number | null }) {
  if (cents === null) return null;
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5">
        <Amount cents={cents} />
      </dd>
    </div>
  );
}

function InvoiceDetails({ selected, cardId }: { selected: Comparison; cardId: string }) {
  const t = useTranslations("pluggyInvoices");
  const format = useFormatter();
  const router = useRouter();
  const toast = useToast();
  const [adjustment, setAdjustment] = useState<string | null>(null);
  const [origin, setOrigin] = useState<string | null>(null);
  const { cycle, payment, lines } = selected;
  const hasOrigin = selected.cardOrigins.some(({ cardLast4 }) => (cardLast4 ?? "") === origin);
  const filtered = origin !== null && hasOrigin ? lines.filter(({ cardLast4 }) => (cardLast4 ?? "") === origin) : lines;
  const grouped = { unresolved: [] as Line[], matched: [] as Line[], other: [] as Line[] };
  for (const line of filtered) {
    if (line.status === "linked") grouped.matched.push(line);
    else if (line.status === "ignored" || (line.status === "adjustment" && !line.sourceExternalId))
      grouped.other.push(line);
    else grouped.unresolved.push(line);
  }
  const day = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });

  return (
    <>
      <Metrics selected={selected} />
      <section id="pluggy-invoice-transactions" className={`${card} scroll-mt-24 gap-3`}>
        <div>
          <h2 className="font-semibold">{t("lines.title")}</h2>
          {!lines.length && <p className="mt-1 text-sm text-muted">{t("lines.empty")}</p>}
        </div>
        {selected.cardOrigins.length > 0 && (
          <div className="grid min-w-0 gap-2">
            <h3 className="text-sm font-semibold">{t("origins.title")}</h3>
            <div role="group" aria-label={t("origins.title")} className="flex min-w-0 flex-wrap gap-2">
              <button type="button" className={btn} aria-pressed={!hasOrigin} onClick={() => setOrigin(null)}>
                {t("origins.all")}
              </button>
              {selected.cardOrigins.map(({ cardLast4, lineCount, reportedCents }) => {
                const key = cardLast4 ?? "";
                const label = cardLast4 ? t("origins.last4", { last4: cardLast4 }) : t("origins.unknown");
                return (
                  <button
                    type="button"
                    key={key}
                    className={`${btn} !h-auto flex-wrap !py-2 aria-pressed:!bg-accent-soft`}
                    aria-pressed={origin === key}
                    onClick={() => setOrigin(key)}
                  >
                    <span>{label}</span>
                    <span className="text-xs text-muted">{t("origins.count", { count: lineCount })}</span>
                    {reportedCents !== null && <Amount cents={reportedCents} />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <LineGroup group="unresolved" lines={grouped.unresolved} onAdjustment={setAdjustment} open />
        <LineGroup group="matched" lines={grouped.matched} />
        <LineGroup group="other" lines={grouped.other} />
      </section>
      <div className="grid min-w-0 items-start gap-3 md:grid-cols-2">
        <section className={`${card} gap-2.5`}>
          <div>
            <h2 className="font-semibold">{t("cycle.title")}</h2>
            <p className="mt-1 text-sm text-muted">{t(cycle ? "cycle.description" : "cycle.unavailable")}</p>
          </div>
          {cycle && (
            <>
              <p className="text-sm font-medium">
                {t("cycle.period", { from: day(cycle.startAfterDay), to: day(cycle.endDay) })}
              </p>
              <dl className="flex min-w-0 flex-wrap gap-x-5 gap-y-2">
                <Fact label={t("cycle.approximate")} cents={cycle.localTotalCents} />
                <Fact label={t("cycle.difference")} cents={cycle.differenceCents} />
              </dl>
              {cycle.unconfirmedCount > 0 && (
                <p className="text-xs text-muted">{t("cycle.unconfirmedCount", { count: cycle.unconfirmedCount })}</p>
              )}
            </>
          )}
        </section>
        <section className={`${card} gap-2.5`}>
          <div>
            <h2 className="font-semibold">{t("payment.title")}</h2>
            <p className="mt-1 text-sm text-muted">{t(`payment.${payment.state}`)}</p>
          </div>
          {payment.state !== "unknown" && (
            <dl className="flex min-w-0 flex-wrap gap-x-5 gap-y-2">
              <Fact label={t("payment.amount")} cents={payment.reportedCents} />
              <Fact label={t("payment.charges")} cents={payment.chargesCents} />
              <Fact label={t("payment.balance")} cents={payment.remainingCents} />
            </dl>
          )}
        </section>
      </div>
      {adjustment && (
        <PluggyCardAdjustmentReview
          input={{ cardId, billId: selected.bill.id, externalId: adjustment }}
          onClose={() => setAdjustment(null)}
          onApproved={() => {
            setAdjustment(null);
            toast(t("adjustments.saved"));
            router.refresh();
          }}
        />
      )}
    </>
  );
}

function PendingPurchases({ data, cardId }: { data: PendingData; cardId: string }) {
  const t = useTranslations("pluggyInvoices.pendingPurchases");
  const origins = useTranslations("pluggyInvoices.origins");
  const format = useFormatter();
  const [visible, setVisible] = useState(12);
  const date = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });
  return (
    <section className={`${card} gap-3`}>
      <div>
        <h2 className="font-semibold">{t("title")}</h2>
        <p className="mt-1 text-sm text-muted">{t("description")}</p>
      </div>
      {data.status !== "complete" && (
        <p className="text-sm text-muted">{t(data.status === "partial" ? "partial" : "unavailable")}</p>
      )}
      {!data.rows.length && data.status === "complete" && <p className="text-sm text-muted">{t("empty")}</p>}
      {data.rows.length > 0 && (
        <ul className="divide-y divide-border">
          {data.rows.slice(0, visible).map((row) => (
            <li key={row.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 py-3">
              <div className="grid min-w-0 gap-1">
                <p className="text-sm font-semibold wrap-anywhere">{row.description}</p>
                <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted">
                  <time dateTime={row.day}>{date(row.day)}</time>
                  <span>{t(`status.${row.status}`, { date: date(row.lastSeenDay) })}</span>
                  {row.cardLast4 && <span>{origins("last4", { last4: row.cardLast4 })}</span>}
                </p>
                {row.posted && (
                  <>
                    <p className="flex flex-wrap items-baseline gap-x-2 text-xs wrap-anywhere text-muted">
                      {t("posted", { name: row.posted.description, date: date(row.posted.day) })}
                      {row.posted.amountCents !== row.amountCents && <Amount cents={row.posted.amountCents} />}
                    </p>
                    {row.posted.billId && (
                      <Link
                        href={`/open-finance/invoices?${new URLSearchParams({ card: cardId, bill: row.posted.billId })}#pluggy-invoice-transactions`}
                        className="justify-self-start text-sm font-semibold text-accent-soft-text underline"
                      >
                        {t("openBill")}
                      </Link>
                    )}
                  </>
                )}
              </div>
              <Amount cents={row.amountCents} />
            </li>
          ))}
        </ul>
      )}
      {visible < data.rows.length && (
        <button type="button" className={`${btn} self-start`} onClick={() => setVisible((count) => count + 12)}>
          {t("showMore")}
        </button>
      )}
    </section>
  );
}

function Installments({ data, selectedBillId }: { data: InstallmentData; selectedBillId?: string }) {
  const t = useTranslations("pluggyInvoices.installments");
  const format = useFormatter();
  const [visible, setVisible] = useState(12);
  const ordered = [...data.groups].sort(
    (left, right) =>
      Number(right.observed.some(({ billId }) => billId === selectedBillId)) -
      Number(left.observed.some(({ billId }) => billId === selectedBillId)),
  );
  const day = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });
  const month = (value: string) =>
    format.dateTime(new Date(`${value}-01T00:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <section className={`${card} gap-3`}>
      <div className="grid gap-1">
        <h2 className="font-semibold">{t("title")}</h2>
        {data.status === "partial" && <p className="text-sm text-muted">{t("partial")}</p>}
        {data.groups.length === 0 && (
          <p className="text-sm text-muted">{t(data.status === "unavailable" ? "unavailable" : "empty")}</p>
        )}
      </div>
      {ordered.slice(0, visible).map((group) => {
        const observed = group.observed.map((entry) => ({
          key: `billed-${entry.number}-${entry.billId}`,
          number: entry.number,
          amountCents: entry.amountCents,
          date: t(entry.billId === selectedBillId ? "currentBill" : "billed", { date: day(entry.dueDay) }),
          estimated: false,
        }));
        const unbilled = group.unbilled.map((entry) => ({
          key: `unbilled-${entry.number}-${entry.day}`,
          number: entry.number,
          amountCents: entry.amountCents,
          date: t("unbilled", { date: day(entry.day) }),
          estimated: false,
        }));
        const projected = group.projected.map((entry) => ({
          key: `projected-${entry.number}`,
          number: entry.number,
          amountCents: entry.amountCents,
          date: t("projected", { month: month(entry.dueMonth) }),
          estimated: true,
        }));
        const rows = [...observed, ...unbilled, ...projected].sort((left, right) => left.number - right.number);
        const totalProjected = group.projected.reduce((value, entry) => value + entry.amountCents, 0);

        return (
          <details key={group.id} className="group min-w-0 rounded-field border border-border">
            <summary className="grid min-h-11 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 rounded-field px-3 py-2 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
              <span className="text-sm font-semibold wrap-anywhere">{group.description}</span>
              <span
                aria-hidden="true"
                className="shrink-0 rotate-90 text-muted group-open:-rotate-90 motion-safe:transition-transform"
              >
                <Icon name="chevron" size={14} />
              </span>
              <span className="col-span-2 flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted">
                <span>{t("billedCount", { count: observed.length, total: group.total })}</span>
                {group.purchaseDay && <span>{t("purchaseDay", { date: day(group.purchaseDay) })}</span>}
                {projected.length > 0 && (
                  <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
                    {t("projectedTotal")} <Amount cents={totalProjected} />
                  </span>
                )}
              </span>
            </summary>
            {(group.confidence === "ambiguous" || group.confidence === "isolated") && (
              <p className="border-t border-border px-3 py-2 text-xs text-muted">{t(group.confidence)}</p>
            )}
            <ul className="divide-y divide-border border-t border-border px-3">
              {rows.map((row) => (
                <li key={row.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2.5">
                  <div className="grid min-w-0 gap-0.5">
                    <span className="text-sm font-medium">
                      {t("sequence", { number: row.number, total: group.total })}
                    </span>
                    <span className={`text-xs wrap-anywhere ${row.estimated ? "text-accent-fg" : "text-muted"}`}>
                      {row.date}
                    </span>
                  </div>
                  <Amount cents={row.amountCents} />
                </li>
              ))}
            </ul>
          </details>
        );
      })}
      {visible < ordered.length && (
        <button type="button" className={`${btn} self-start`} onClick={() => setVisible((count) => count + 12)}>
          {t("showMore")}
        </button>
      )}
    </section>
  );
}

export function PluggyInvoiceReconciliation({ result, cardId }: { result: Result; cardId: string }) {
  const t = useTranslations("pluggyInvoices");
  const format = useFormatter();
  const router = useRouter();
  const toast = useToast();
  const id = useId();
  const [busy, startRefresh] = useTransition();
  const [switchingBill, startSwitch] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const data = result.ok ? result.data : null;
  const currentCardId = data?.card.id || cardId;
  const backHref = currentCardId ? `/cartoes#cartao-${encodeURIComponent(currentCardId)}` : "/cartoes";

  useEffect(() => {
    if (retryAt === null) return;
    const timer = window.setTimeout(() => setRetryAt(null), Math.max(0, retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryAt]);

  function refresh() {
    if (!data || busy || switchingBill || retryAt !== null) return;
    setError(null);
    startRefresh(async () => {
      try {
        const response = await refreshPluggyInvoiceData({ cardId: data.card.id });
        if (response.ok) {
          if (response.data.complete) toast(t("refreshed"));
          router.refresh();
        } else {
          setError(response.error);
          const retry = Date.parse(response.retryAt ?? "");
          setRetryAt(Number.isFinite(retry) ? retry : null);
        }
      } catch {
        setError(t("errors.fetchFailed"));
      }
    });
  }

  return (
    <div className={`${page} !max-w-5xl`}>
      <PageHeader title={t("title")} sub={data?.card.name}>
        <Link href={backHref} className={btn}>
          <span className="rotate-180" aria-hidden="true">
            <Icon name="chevron" size={14} />
          </span>
          {t(currentCardId ? "back" : "backToCards")}
        </Link>
        {data && (
          <button
            type="button"
            className={btnAccent}
            disabled={busy || switchingBill || retryAt !== null}
            onClick={refresh}
          >
            <Icon name="refresh" size={15} />
            {t(busy ? "refreshing" : "refresh")}
          </button>
        )}
      </PageHeader>
      {!result.ok && (
        <p role="alert" className={`${card} text-sm text-neg`}>
          {result.error}
        </p>
      )}
      {error && (
        <div className="grid gap-1 rounded-field bg-neg-soft p-3 text-sm text-neg">
          <p role="alert">{error}</p>
          {retryAt !== null && (
            <p>{t("retryAvailable", { time: format.dateTime(retryAt, { timeStyle: "medium" }) })}</p>
          )}
        </div>
      )}
      {data && (
        <>
          <section className={`${card} gap-2`} aria-busy={switchingBill}>
            {data.bills.length > 0 && (
              <fieldset disabled={busy || switchingBill} className="min-w-0 sm:max-w-sm">
                <FieldSelect
                  id={id}
                  label={t("bill")}
                  value={data.selected?.bill.id ?? ""}
                  options={data.bills.map((bill) => ({
                    value: bill.id,
                    label: t("billOption", {
                      date: format.dateTime(new Date(bill.dueDay), { dateStyle: "medium", timeZone: "UTC" }),
                    }),
                    sublabel: `R$ ${money2(bill.totalCents / 100)}`,
                  }))}
                  onChange={(billId) => {
                    setError(null);
                    startSwitch(() =>
                      router.replace(
                        `/open-finance/invoices?${new URLSearchParams({ card: data.card.id, bill: billId })}`,
                        { scroll: false },
                      ),
                    );
                  }}
                />
              </fieldset>
            )}
            {data.collectedAt && (
              <p className="text-xs text-muted">
                <time dateTime={data.collectedAt}>
                  {t("collectedAt", {
                    date: format.dateTime(new Date(data.collectedAt), {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "America/Sao_Paulo",
                    }),
                  })}
                </time>
              </p>
            )}
            {data.selected?.bill.closingDay && (
              <p className="text-xs text-muted">
                <time dateTime={data.selected.bill.closingDay}>
                  {t("closingDay", {
                    date: format.dateTime(new Date(data.selected.bill.closingDay), {
                      dateStyle: "medium",
                      timeZone: "UTC",
                    }),
                  })}
                </time>
              </p>
            )}
            {data.cacheStatus === "partial" && (
              <p role="status" className="rounded-field bg-warn-soft p-2.5 text-sm text-text">
                {t("cachePartial")}
              </p>
            )}
            {data.cacheStatus === "empty" && <p className="text-sm text-muted">{t("noCached")}</p>}
            {data.cacheStatus !== "empty" && data.bills.length === 0 && (
              <p className="text-sm text-muted">{t("noBills")}</p>
            )}
          </section>
          {data.selected && (
            <InvoiceDetails key={data.selected.bill.id} selected={data.selected} cardId={currentCardId} />
          )}
          {data.collectedAt && <PendingPurchases data={data.pendingPurchases} cardId={currentCardId} />}
          {data.collectedAt && <Installments data={data.installments} selectedBillId={data.selected?.bill.id} />}
        </>
      )}
    </div>
  );
}
