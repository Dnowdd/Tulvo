"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { PluggyInvestmentMovements } from "@/components/investimentos/PluggyInvestmentMovements";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { useToast } from "@/components/ui/ToastProvider";
import {
  loadPluggyInvestmentLinks,
  setPluggyInvestmentValueSource,
  updatePluggyInvestmentLink,
} from "@/lib/actions/pluggy-investment-links";
import { refreshPluggyInvestmentPositions } from "@/lib/actions/pluggy-investment-positions";
import type { HoldingDTO } from "@/lib/investments";
import { money2 } from "@/lib/format";
import { btn, btnAccent, card, page } from "@/lib/ui";

type Result = Awaited<ReturnType<typeof loadPluggyInvestmentLinks>>;
type Data = Extract<Result, { ok: true }>["data"];
type PositionLink = Data["links"][number];

function BankValue({ cents }: { cents: number | null }) {
  const t = useTranslations("pluggyPositions");
  return cents === null ? (
    <span className="text-sm text-muted">{t("unavailable")}</span>
  ) : (
    <Money value={cents / 100} size={16} />
  );
}

function PositionPicker({
  holding,
  link,
  data,
  onClose,
  onSaved,
}: {
  holding: HoldingDTO;
  link: PositionLink | undefined;
  data: Data;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("pluggyPositions");
  const [positionId, setPositionId] = useState(link?.active ? link.investmentId : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, startUpdate] = useTransition();
  const occupied = new Set(
    data.links.filter((entry) => entry.active && entry.holdingId !== holding.id).map((entry) => entry.investmentId),
  );
  const options = data.positions.map((entry) => ({
    value: entry.id,
    label: entry.name,
    sublabel: t("optionValue", { amount: money2(entry.balanceCents / 100) }),
    disabled: occupied.has(entry.id) || entry.status === "failed",
  }));

  function update(investmentId: string | null) {
    if (busy) return;
    setError(null);
    startUpdate(async () => {
      try {
        const result = await updatePluggyInvestmentLink({ holdingId: holding.id, investmentId });
        if (result.ok) onSaved();
        else setError(result.error);
      } catch {
        setError(t("errors.save"));
      }
    });
  }

  return (
    <Modal title={t("choosePosition")} description={holding.name} onClose={onClose} busy={busy}>
      <div className="grid min-w-0 gap-4">
        {options.length ? (
          <SearchableSelect
            label={t("bankPosition")}
            value={positionId}
            options={options}
            onChange={setPositionId}
            disabled={busy}
          />
        ) : (
          <p className="text-sm text-muted">{t("noPositions")}</p>
        )}
        {error && (
          <p role="alert" className="text-sm text-neg">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {link && (
            <button type="button" className={btn} disabled={busy} onClick={() => update(null)}>
              {t("unlink")}
            </button>
          )}
          <button type="button" className={btnAccent} disabled={busy || !positionId} onClick={() => update(positionId)}>
            {t("saveLink")}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function PluggyInvestmentPositions({ result, holdings }: { result: Result; holdings: HoldingDTO[] }) {
  const t = useTranslations("pluggyPositions");
  const format = useFormatter();
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [busy, startUpdate] = useTransition();
  const [editing, setEditing] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const data = result.ok ? result.data : null;
  const links = new Map(data?.links.map((link) => [link.holdingId, link]));
  const withMovementMatches = new Set(data?.holdingsWithMovementMatches);
  const selected = holdings.find(({ id }) => id === editing);
  const selectedForReview = holdings.find(({ id }) => id === reviewing);
  const day = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });

  function refresh() {
    setError(null);
    startUpdate(async () => {
      try {
        const response = await refreshPluggyInvestmentPositions();
        if (!response.ok) setError(response.error);
        else toast(response.data.failed || response.data.partial ? t("partial") : t("refreshed"));
        router.refresh();
      } catch {
        setError(t("errors.refresh"));
      }
    });
  }

  function changeSource(holdingId: string, useBankValue: boolean) {
    setError(null);
    startUpdate(async () => {
      try {
        const response = await setPluggyInvestmentValueSource({ holdingId, useBankValue });
        if (!response.ok) setError(response.error);
        else router.refresh();
      } catch {
        setError(t("errors.save"));
      }
    });
  }

  return (
    <div className={`${page} !max-w-5xl`}>
      <PageHeader title={t("title")} sub={t("description")}>
        <Link className={btn} href="/investimentos">
          {t("back")}
        </Link>
        {data?.configured && (
          <button type="button" className={btnAccent} disabled={busy} onClick={refresh}>
            <Icon name="refresh" size={15} />
            {t(busy ? "working" : "refresh")}
          </button>
        )}
      </PageHeader>
      {(!result.ok || error) && (
        <p role="alert" className={`${card} text-sm text-neg`}>
          {error ?? (!result.ok ? result.error : null)}
        </p>
      )}
      {data && !data.configured && (
        <section className={`${card} gap-3`}>
          <p className="text-sm text-muted">{t("configureHelp")}</p>
          <Link className={`${btn} self-start`} href="/conta#meu-pluggy">
            {t("configure")}
          </Link>
        </section>
      )}
      {data?.configured && !holdings.length && <p className={`${card} text-sm text-muted`}>{t("empty")}</p>}
      {data?.checkedAt && (
        <p className="text-sm text-muted">
          {t("lastChecked", {
            stamp: format.dateTime(new Date(data.checkedAt), {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "America/Sao_Paulo",
            }),
          })}
        </p>
      )}
      {data &&
        holdings
          .filter(({ id }) => data.configured || withMovementMatches.has(id))
          .map((holding) => {
            const link = links.get(holding.id);
            const history = data.history[holding.id] ?? [];
            return (
              <section key={holding.id} className={`${card} min-w-0 gap-3`}>
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="font-semibold wrap-anywhere">{holding.name}</h2>
                    {link && <p className="mt-0.5 text-sm wrap-anywhere text-muted">{link.investmentName}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(link?.active || withMovementMatches.has(holding.id)) && (
                      <button className={btn} type="button" disabled={busy} onClick={() => setReviewing(holding.id)}>
                        {t("movements.open")}
                      </button>
                    )}
                    {data.configured && (
                      <button className={btn} type="button" disabled={busy} onClick={() => setEditing(holding.id)}>
                        {t(link ? "changeLink" : "choosePosition")}
                      </button>
                    )}
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-3">
                  <div>
                    <dt className="text-xs text-muted">{t("manual")}</dt>
                    <dd>
                      <Money value={holding.manualValue} size={16} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("bank")}</dt>
                    <dd>
                      <BankValue cents={link?.bankValueCents ?? null} />
                    </dd>
                    {link?.bankDay && (
                      <dd>
                        <time className="text-xs text-muted" dateTime={link.bankDay}>
                          {day(link.bankDay)}
                        </time>
                      </dd>
                    )}
                  </div>
                </dl>
                {link?.active && link.bankValueCents !== null && (
                  <fieldset className="flex flex-wrap gap-3" disabled={busy}>
                    <legend className="mb-2 text-xs text-muted">{t("useValue")}</legend>
                    {(["local", "bank"] as const).map((source) => (
                      <label className="flex items-center gap-1.5 text-sm" key={source}>
                        <input
                          type="radio"
                          className="accent-accent"
                          name={`value-${holding.id}`}
                          checked={holding.valueSource === source}
                          onChange={() => changeSource(holding.id, source === "bank")}
                        />
                        {t(source === "local" ? "manual" : "bank")}
                      </label>
                    ))}
                  </fieldset>
                )}
                {link && !link.active && <p className="text-xs text-muted">{t("inactive")}</p>}
                {link?.active &&
                  link.bankObservedAt &&
                  data.checkedAt &&
                  Date.parse(link.bankObservedAt) < Date.parse(data.checkedAt) && (
                    <p className="text-xs text-muted">{t("stale")}</p>
                  )}
                {history.length > 0 && (
                  <details className="group rounded-field border border-border">
                    <summary className="cursor-pointer p-3 text-sm font-semibold">{t("history")}</summary>
                    <ul className="max-h-52 divide-y divide-border overflow-y-auto border-t border-border px-3">
                      {history.map(({ day: recordedDay, investmentId, valueCents }) => (
                        <li
                          key={`${investmentId}-${recordedDay}`}
                          className="flex flex-wrap justify-between gap-2 py-2"
                        >
                          <time className="text-sm text-muted" dateTime={recordedDay}>
                            {day(recordedDay)}
                          </time>
                          <BankValue cents={valueCents} />
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </section>
            );
          })}
      {data && selected && (
        <PositionPicker
          key={selected.id}
          holding={selected}
          link={links.get(selected.id)}
          data={data}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            toast(t("saved"));
            router.refresh();
          }}
        />
      )}
      {selectedForReview && (
        <PluggyInvestmentMovements
          key={selectedForReview.id}
          holdingId={selectedForReview.id}
          name={selectedForReview.name}
          onClose={() => {
            setReviewing(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
