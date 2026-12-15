"use client";

import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { DatePicker } from "@/components/ui/DatePicker";
import { Icon } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import type { PluggyStatementCoverage } from "@/lib/actions/pluggy-coverage";
import { stagePluggyCoverageRange } from "@/lib/actions/pluggy-sync";
import { parseDay } from "@/lib/dates";
import { btn, btnAccent, card, page } from "@/lib/ui";

type Range = PluggyStatementCoverage["range"];
type ConnectedAccount = PluggyStatementCoverage["links"][number];
type Period = Range & { covered: boolean };
type RecheckResult = { period: Range } & ({ error: string } | { coverageConfirmed: boolean; review: number });

const dayMs = 86_400_000;

function coverageHref(range: Range, fromHistory: boolean, linkId?: string) {
  const search = new URLSearchParams(range);
  if (fromHistory) search.set("origin", "history");
  if (linkId) search.set("linkId", linkId);
  return `/open-finance/coverage?${search}`;
}

function usePeriodLabel() {
  const t = useTranslations("pluggyCoverage");
  const format = useFormatter();
  return ({ from, to }: Range) => {
    const start = format.dateTime(parseDay(from), { dateStyle: "medium", timeZone: "UTC" });
    if (from === to) return start;
    return t("periodRange", {
      from: start,
      to: format.dateTime(parseDay(to), { dateStyle: "medium", timeZone: "UTC" }),
    });
  };
}

function CoverageRange({
  range,
  limits,
  adjusted,
  linkId,
  fromHistory,
}: Pick<PluggyStatementCoverage, "range" | "limits" | "adjusted"> & { linkId?: string; fromHistory: boolean }) {
  const t = useTranslations("pluggyCoverage");
  const formatPeriod = usePeriodLabel();
  const router = useRouter();
  const fromId = useId();
  const toId = useId();
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [navigating, startNavigation] = useTransition();

  function applyPeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (from === range.from && to === range.to) return;
    startNavigation(() => router.push(coverageHref({ from, to }, fromHistory, linkId), { scroll: false }));
  }

  return (
    <form className={`${card} gap-3 !p-4`} onSubmit={applyPeriod}>
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto] sm:gap-3">
        <div>
          <label htmlFor={fromId} className="mb-1 block text-sm font-semibold">
            {t("from")}
          </label>
          <DatePicker id={fromId} ariaLabel={t("from")} value={from} onChange={setFrom} min={limits.from} max={to} />
        </div>
        <div>
          <label htmlFor={toId} className="mb-1 block text-sm font-semibold">
            {t("to")}
          </label>
          <DatePicker id={toId} ariaLabel={t("to")} value={to} onChange={setTo} min={from} max={limits.to} />
        </div>
        <button
          type="submit"
          className={`${btnAccent} min-h-10`}
          disabled={navigating || (from === range.from && to === range.to)}
        >
          {t(navigating ? "applying" : "apply")}
        </button>
      </div>
      {adjusted && (
        <p role="status" className="rounded-field bg-warn-soft px-3 py-2 text-sm text-text">
          {t("adjusted", { period: formatPeriod(range) })}
        </p>
      )}
    </form>
  );
}

function CoverageAccount({ account }: { account: ConnectedAccount }) {
  const t = useTranslations("pluggyCoverage");
  const formatPeriod = usePeriodLabel();
  const router = useRouter();
  const busyRef = useRef(false);
  const feedback = useRef<HTMLDivElement>(null);
  const [fetching, setFetching] = useState<string | null>(null);
  const [result, setResult] = useState<RecheckResult | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const periods: Period[] = [
    ...account.windows.map((period) => ({ ...period, covered: true })),
    ...account.gaps.map((period) => ({ ...period, covered: false })),
  ].sort((left, right) => left.from.localeCompare(right.from));

  useEffect(() => {
    if (result) feedback.current?.focus();
  }, [result]);

  async function recheck(period: Range) {
    if (busyRef.current) return;
    busyRef.current = true;
    setFetching(period.from);
    setResult(null);
    try {
      const response = await stagePluggyCoverageRange({
        id: account.id,
        fromDay: period.from,
        toDay: period.to,
      });
      setResult(
        response.ok
          ? { period, coverageConfirmed: response.data.coverageConfirmed, review: response.data.review }
          : { period, error: response.error },
      );
      startRefresh(() => router.refresh());
    } catch {
      setResult({ period, error: t("requestFailed") });
    } finally {
      busyRef.current = false;
      setFetching(null);
    }
  }

  return (
    <section className={`${card} gap-3 !p-4 sm:!p-5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-base font-bold wrap-anywhere">{account.name}</h2>
        <p className="text-xs text-muted">
          {t("coveredDays", { covered: account.coveredDays, total: account.totalDays })}
        </p>
      </div>
      {periods.length > 0 && (
        <div aria-hidden="true" className="flex h-2 min-w-0 gap-0.5 overflow-hidden rounded-full bg-surface-2">
          {periods.map((period) => (
            <span
              key={period.from}
              className={`min-w-0 basis-0 ${period.covered ? "bg-accent" : "bg-warn/45"}`}
              style={{ flexGrow: (Date.parse(period.to) - Date.parse(period.from)) / dayMs + 1 }}
            />
          ))}
        </div>
      )}
      {!account.canStageReview && (
        <p className="text-sm text-muted">
          {t("consultMode")}{" "}
          <Link
            href={`/contas#conta-${account.bankAccountId}`}
            className="font-semibold text-accent-soft-text underline"
          >
            {t("goToAccounts")}
          </Link>
        </p>
      )}
      {result && (
        <div
          ref={feedback}
          tabIndex={-1}
          className={`grid gap-1 rounded-field p-3 focus-visible:outline-2 focus-visible:outline-accent ${"error" in result ? "bg-neg-soft" : "bg-surface-2"}`}
        >
          <p className="text-xs text-muted">{formatPeriod(result.period)}</p>
          {"error" in result ? (
            <p className="text-sm text-neg" role="alert">
              {result.error}
            </p>
          ) : (
            <>
              <p className="text-sm font-semibold" role="status">
                {t(result.coverageConfirmed ? "recheckComplete" : "recheckPartial")}
              </p>
              <p className="text-sm text-muted">{t("reviewCount", { count: result.review })}</p>
              {result.review > 0 && (
                <Link
                  className={`${btn} mt-1 self-start`}
                  href={{
                    pathname: "/extrato",
                    query: { conta: account.bankAccountId, importar: "1", pluggyReview: account.id },
                  }}
                  prefetch={false}
                >
                  {t("openReview")}
                </Link>
              )}
            </>
          )}
        </div>
      )}
      <ul className="divide-y divide-border border-y border-border">
        {periods.map((period) => {
          const rangeId = `coverage-${account.id}-${period.from}`;
          return (
            <li key={period.from} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
              <div className="min-w-0 flex-1">
                <p id={rangeId} className="text-sm font-semibold">
                  {formatPeriod(period)}
                </p>
                <p className="mt-0.5 text-xs text-muted">{t(period.covered ? "covered" : "unconfirmed")}</p>
              </div>
              {!period.covered && (
                <div className="flex w-full flex-wrap gap-1.5 sm:w-auto">
                  {account.canStageReview && (
                    <button
                      type="button"
                      className={`${btn} !h-9 !px-3 !text-xs`}
                      aria-describedby={rangeId}
                      disabled={fetching !== null || refreshing}
                      onClick={() => void recheck(period)}
                    >
                      <Icon name="refresh" size={13} />
                      {t(fetching === period.from ? "checking" : "check")}
                    </button>
                  )}
                  <Link
                    className={`${btn} !h-9 !px-3 !text-xs`}
                    href={{
                      pathname: "/extrato",
                      query: { conta: account.bankAccountId, importar: "1", source: "csv" },
                    }}
                    aria-describedby={rangeId}
                    prefetch={false}
                  >
                    {t("csv")}
                  </Link>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function PluggyCoverage({
  data,
  linkId,
  fromHistory,
}: {
  data: PluggyStatementCoverage | null;
  linkId?: string;
  fromHistory: boolean;
}) {
  const t = useTranslations("pluggyCoverage");
  const historyText = useTranslations("pluggyHistory");
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const accounts = data?.links.filter((account) => !linkId || account.id === linkId) ?? [];

  return (
    <div className={`${page} !max-w-5xl`}>
      <PageHeader title={t("title")} sub={t("description")}>
        <Link href={fromHistory ? "/open-finance/history" : "/contas"} className={btn}>
          <span aria-hidden="true" className="rotate-180">
            <Icon name="chevron" size={14} />
          </span>
          {historyText(fromHistory ? "backToHistory" : "backToAccounts")}
        </Link>
      </PageHeader>
      {!data ? (
        <section className={`${card} items-start gap-3`}>
          <p role="alert" className="text-sm text-neg">
            {t("loadFailed")}
          </p>
          <button
            type="button"
            className={btn}
            disabled={refreshing}
            onClick={() => startRefresh(() => router.refresh())}
          >
            {t(refreshing ? "checking" : "retry")}
          </button>
        </section>
      ) : !data.enabled || !data.links.length ? (
        <section className={`${card} items-start gap-2`}>
          <h2 className="font-semibold">{t(data.enabled ? "empty.title" : "disabled.title")}</h2>
          <p className="text-sm text-muted">{t(data.enabled ? "empty.description" : "disabled.description")}</p>
          {data.enabled && (
            <Link href="/contas" className={`${btn} mt-1`}>
              {t("goToAccounts")}
            </Link>
          )}
        </section>
      ) : (
        <>
          <CoverageRange
            key={`${data.range.from}:${data.range.to}`}
            range={data.range}
            limits={data.limits}
            adjusted={data.adjusted}
            linkId={linkId}
            fromHistory={fromHistory}
          />
          {linkId && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted">{t(accounts.length ? "filtered" : "unknownAccount")}</p>
              <Link href={coverageHref(data.range, fromHistory)} className={btn}>
                {t("allAccounts")}
              </Link>
            </div>
          )}
          {!!accounts.length && <p className="text-sm text-muted">{t("coverageHelp")}</p>}
          {accounts.map((account) => (
            <CoverageAccount key={`${account.id}:${data.range.from}:${data.range.to}`} account={account} />
          ))}
        </>
      )}
    </div>
  );
}
