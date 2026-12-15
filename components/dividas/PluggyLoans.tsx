"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { useToast } from "@/components/ui/ToastProvider";
import { loadPluggyLoans, refreshPluggyLoans, updatePluggyLoanLink } from "@/lib/actions/pluggy-loans";
import type { DebtDTO } from "@/lib/debts";
import type { PluggyLoan } from "@/lib/pluggy/loans";
import { btn, btnAccent, card, page } from "@/lib/ui";

type Result = Awaited<ReturnType<typeof loadPluggyLoans>>;
type Data = Extract<Result, { ok: true }>["data"];
type LoanLink = Data["links"][number];
type LoanEntry = {
  key: string;
  loan: PluggyLoan | null;
  link: LoanLink | undefined;
  bank: string | null;
  observedAt: string | null;
  canLink: boolean;
};
const PAGE_SIZE = 15;

function LoanFacts({ loan }: { loan: PluggyLoan }) {
  const t = useTranslations("pluggyLoans");
  const format = useFormatter();
  const date = (day: string) => format.dateTime(new Date(day), { dateStyle: "medium", timeZone: "UTC" });
  const counts = Object.entries(loan.installments).filter(
    (entry): entry is [keyof PluggyLoan["installments"], number] => entry[1] !== null,
  );

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="min-w-0">
          <dt className="text-xs text-muted">{t("outstanding")}</dt>
          <dd>
            {loan.outstandingCents === null ? (
              t("unavailable")
            ) : (
              <Money value={loan.outstandingCents / 100} size={18} />
            )}
          </dd>
        </div>
        {loan.contractAmountCents !== null && (
          <div className="min-w-0">
            <dt className="text-xs text-muted">{t("contractAmount")}</dt>
            <dd>
              <Money value={loan.contractAmountCents / 100} size={18} />
            </dd>
          </div>
        )}
        {loan.firstDueDay && (
          <div>
            <dt className="text-xs text-muted">{t("firstDue")}</dt>
            <dd className="text-sm">
              <time dateTime={loan.firstDueDay}>{date(loan.firstDueDay)}</time>
            </dd>
          </div>
        )}
        {loan.finalDueDay && (
          <div>
            <dt className="text-xs text-muted">{t("finalDue")}</dt>
            <dd className="text-sm">
              <time dateTime={loan.finalDueDay}>{date(loan.finalDueDay)}</time>
            </dd>
          </div>
        )}
      </dl>
      {counts.length > 0 && (
        <dl className="grid grid-cols-2 gap-3 rounded-field bg-surface-2 p-3 sm:grid-cols-4">
          {counts.map(([key, count]) => (
            <div key={key}>
              <dt className="text-xs text-muted">{t(`installments.${key}`)}</dt>
              <dd className={`text-sm font-semibold ${key === "pastDue" && count > 0 ? "text-neg" : ""}`}>
                {format.number(count)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <PaymentList
        title={t("scheduledPayments")}
        rows={loan.irregularPayments.map(({ dueDay, amountCents }) => ({ day: dueDay, cents: amountCents }))}
      />
      <PaymentList
        title={t("recordedPayments")}
        rows={loan.payments.map(({ paidDay, paidCents }) => ({ day: paidDay, cents: paidCents }))}
      />
    </>
  );
}

function PaymentList({ title, rows }: { title: string; rows: { day: string; cents: number }[] }) {
  const format = useFormatter();
  if (!rows.length) return null;

  return (
    <details className="rounded-field border border-border">
      <summary className="cursor-pointer p-3 text-sm font-semibold">{title}</summary>
      <ul className="max-h-56 divide-y divide-border overflow-y-auto border-t border-border px-3">
        {rows.map(({ day, cents }, index) => (
          <li key={`${day}-${cents}-${index}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <time dateTime={day} className="text-sm text-muted">
              {format.dateTime(new Date(day), { dateStyle: "medium", timeZone: "UTC" })}
            </time>
            <Money value={cents / 100} size={15} />
          </li>
        ))}
      </ul>
    </details>
  );
}

function LoanLinkPicker({
  entry,
  debts,
  occupied,
  onClose,
  onSaved,
}: {
  entry: LoanEntry;
  debts: DebtDTO[];
  occupied: Set<string>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("pluggyLoans");
  const format = useFormatter();
  const [debtId, setDebtId] = useState(entry.link?.debtId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, startUpdate] = useTransition();
  const options = debts.filter(
    ({ kind, settled, id }) => kind === "A_PAGAR" && !settled && (!occupied.has(id) || id === entry.link?.debtId),
  );
  const loanName =
    entry.loan && (entry.loan.name === entry.loan.kind ? t(`kinds.${entry.loan.kind}`) : entry.loan.name);

  function save() {
    const input = entry.link
      ? { debtId: entry.link.debtId, loanId: null, version: entry.link.version }
      : debtId && entry.loan
        ? { debtId, loanId: entry.loan.id }
        : null;
    if (!input) return;
    setError(null);
    startUpdate(async () => {
      try {
        const response = await updatePluggyLoanLink(input);
        if (response.ok) onSaved();
        else setError(response.error);
      } catch {
        setError(t("errors.save"));
      }
    });
  }

  return (
    <Modal title={t(entry.link ? "manage" : "link")} description={loanName ?? undefined} onClose={onClose} busy={busy}>
      <div className="grid min-w-0 gap-4">
        {!entry.link &&
          (options.length ? (
            <SearchableSelect
              label={t("localDebt")}
              value={debtId}
              onChange={setDebtId}
              disabled={busy}
              options={options.map(({ id, counterpart, description, amount }) => ({
                value: id,
                label: counterpart,
                sublabel: [description, format.number(amount, { style: "currency", currency: "BRL" })]
                  .filter(Boolean)
                  .join(" · "),
              }))}
            />
          ) : (
            <div className="grid justify-items-start gap-2">
              <p className="text-sm text-muted">{t("noEligible")}</p>
              <Link className={btn} href="/dividas">
                {t("back")}
              </Link>
            </div>
          ))}
        {error && (
          <p role="alert" className="text-sm text-neg">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {entry.link ? (
            <button type="button" className={btn} disabled={busy} onClick={save}>
              {t("unlink")}
            </button>
          ) : (
            options.length > 0 && (
              <button type="button" className={btnAccent} disabled={busy || !debtId} onClick={save}>
                {t("save")}
              </button>
            )
          )}
        </div>
      </div>
    </Modal>
  );
}

export function PluggyLoans({ result, debts }: { result: Result; debts: DebtDTO[] }) {
  const t = useTranslations("pluggyLoans");
  const format = useFormatter();
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [busy, startUpdate] = useTransition();
  const data = result.ok ? result.data : null;
  const debtsById = new Map(debts.map((debt) => [debt.id, debt]));
  const linkedLoans = new Map(
    data?.links.filter(({ status }) => status !== "disconnected").map((link) => [link.loanId, link]),
  );
  const entries: LoanEntry[] = (data?.items ?? []).flatMap(({ name, loans }) =>
    loans.map((loan) => ({
      key: loan.id,
      loan,
      link: linkedLoans.get(loan.id),
      bank: name,
      observedAt: loan.observedAt,
      canLink: loan.canLink,
    })),
  );
  const visibleDebtIds = new Set(entries.flatMap(({ link }) => (link ? [link.debtId] : [])));
  for (const link of data?.links ?? []) {
    if (!visibleDebtIds.has(link.debtId)) {
      entries.push({
        key: link.debtId,
        loan: link.loan,
        link,
        bank: null,
        observedAt: link.lastObservedAt,
        canLink: false,
      });
    }
  }
  const selected = entries.find(({ key }) => key === editing);
  const stamp = (value: string) =>
    format.dateTime(new Date(value), {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "America/Sao_Paulo",
    });

  function refresh() {
    setError(null);
    startUpdate(async () => {
      try {
        const response = await refreshPluggyLoans();
        if (!response.ok) setError(response.error);
        router.refresh();
      } catch {
        setError(t("errors.refresh"));
      }
    });
  }

  return (
    <div className={`${page} !max-w-5xl`}>
      <PageHeader title={t("title")} sub={t("description")}>
        <Link href="/dividas" className={btn}>
          {t("back")}
        </Link>
        {data?.configured && (
          <button type="button" className={btnAccent} disabled={busy} onClick={refresh}>
            <Icon name="refresh" size={15} />
            {t(busy ? "working" : "refresh")}
          </button>
        )}
      </PageHeader>
      {(error || !result.ok) && (
        <p role="alert" className={`${card} text-sm text-neg`}>
          {error ?? (!result.ok ? result.error : null)}
        </p>
      )}
      {data && !data.configured && (
        <section className={`${card} items-start gap-3`}>
          <p className="text-sm text-muted">{t("configureHelp")}</p>
          <Link href="/conta#meu-pluggy" className={btn}>
            {t("configure")}
          </Link>
        </section>
      )}
      {data?.checkedAt && <p className="text-sm text-muted">{t("lastChecked", { date: stamp(data.checkedAt) })}</p>}
      {data?.items.some(({ status }) => status === "failed" || status === "partial") && (
        <p role="status" className="text-sm text-muted">
          {t("partial")}
        </p>
      )}
      {data?.configured && !entries.length && (
        <p className={`${card} text-sm text-muted`}>{t(data.checkedAt ? "empty" : "firstFetch")}</p>
      )}
      {entries.slice(0, visible).map((entry) => {
        const debt = entry.link ? debtsById.get(entry.link.debtId) : undefined;
        const kind = entry.loan ? t(`kinds.${entry.loan.kind}`) : null;
        const title =
          entry.loan && entry.loan.name !== entry.loan.kind
            ? entry.loan.name
            : (kind ?? debt?.counterpart ?? t("contract"));
        const subtitle = [entry.bank, kind !== title ? kind : null].filter(Boolean).join(" · ");
        const disconnected = entry.link?.status === "disconnected";
        const stale = entry.link?.status === "stale" || (!entry.link && !entry.canLink);
        return (
          <section key={entry.key} className={`${card} gap-3`}>
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-semibold wrap-anywhere">{title}</h2>
                {subtitle && <p className="text-xs wrap-anywhere text-muted">{subtitle}</p>}
              </div>
              {(entry.canLink || entry.link) && (
                <button type="button" className={btn} disabled={busy} onClick={() => setEditing(entry.key)}>
                  {t(entry.link ? "manage" : "link")}
                </button>
              )}
            </div>
            {debt && (
              <p className="text-sm wrap-anywhere text-muted">
                {t(debt.settled ? "linkedSettled" : "linked", { name: debt.counterpart })}
              </p>
            )}
            {disconnected || stale ? (
              <p className="text-xs text-warn">{t(disconnected ? "disconnected" : "stale")}</p>
            ) : null}
            {entry.loan && <LoanFacts loan={entry.loan} />}
            {entry.observedAt && (
              <p className="text-xs text-muted">{t("reported", { date: stamp(entry.observedAt) })}</p>
            )}
          </section>
        );
      })}
      {entries.length > visible && (
        <button type="button" className={`${btn} self-start`} onClick={() => setVisible(visible + PAGE_SIZE)}>
          {t("more")}
        </button>
      )}
      {selected && (
        <LoanLinkPicker
          key={selected.key}
          entry={selected}
          debts={debts}
          occupied={new Set(data?.links.map(({ debtId }) => debtId))}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            toast(t("saved"));
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
