"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import {
  linkPluggyInvestmentMovement,
  loadPluggyInvestmentMovements,
  refreshPluggyInvestmentMovements,
  unlinkPluggyInvestmentMovement,
  unlinkSavedPluggyInvestmentMovement,
} from "@/lib/actions/pluggy-investment-movements";
import { btn, btnAccent } from "@/lib/ui";

type Result = Awaited<ReturnType<typeof loadPluggyInvestmentMovements>>;
type Data = Extract<Result, { ok: true }>["data"];
type Movement = Data["movements"][number];
type MutationResult = { ok: true } | { ok: false; error: string };

const VISIBLE_MOVEMENTS = 20;

function MovementRow({
  holdingId,
  movement,
  accountId,
  busy,
  onLink,
  onUnlink,
}: {
  holdingId: string;
  movement: Movement;
  accountId: string | null;
  busy: boolean;
  onLink: (transactionId: string) => void;
  onUnlink: (transactionId: string) => void;
}) {
  const t = useTranslations("pluggyPositions.movements");
  const format = useFormatter();
  const [selection, setSelection] = useState("");
  const onlyCandidate = movement.candidates.length === 1 ? movement.candidates[0] : null;
  const candidateId = movement.candidates.some(({ id }) => id === selection) ? selection : "";
  const day = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });
  const currency = (cents: number) => format.number(cents / 100, { style: "currency", currency: "BRL" });
  const amountCents = movement.cashCents ?? movement.grossCents;
  const match = movement.match;

  return (
    <li className="grid min-w-0 gap-3 px-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{t(`kinds.${movement.kind}`)}</h3>
          <p className="text-xs wrap-anywhere text-muted">
            <time dateTime={movement.day}>{day(movement.day)}</time>
            {movement.description && ` · ${movement.description}`}
          </p>
        </div>
        <div className="grid justify-items-end">
          <Money value={(movement.kind === "contribution" ? -amountCents : amountCents) / 100} size={16} />
          {movement.cashCents === null && <span className="text-xs text-muted">{t("gross")}</span>}
        </div>
      </div>

      {match ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-field bg-surface-2 px-3 py-2">
          <div className="min-w-0">
            <p className={`text-xs font-semibold ${match.valid ? "text-pos" : "text-warn"}`}>
              {t(match.valid ? "matched" : "matchChanged")}
            </p>
            <p className="text-xs wrap-anywhere text-muted">
              {match.description} · {match.accountName} · {day(match.day)}
            </p>
            {match.holdingId !== holdingId && (
              <p className="text-xs wrap-anywhere text-muted">{t("matchedHolding", { name: match.holdingName })}</p>
            )}
          </div>
          <button type="button" className={btn} disabled={busy} onClick={() => onUnlink(match.id)}>
            {t("unlink")}
          </button>
        </div>
      ) : movement.cashCents === null ? (
        <p className="text-xs text-muted">{t("missingNet")}</p>
      ) : accountId && onlyCandidate ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-field bg-surface-2 px-3 py-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold">{t("suggested")}</p>
            <p className="text-xs wrap-anywhere text-muted">
              {onlyCandidate.description} · {day(onlyCandidate.day)} · {currency(onlyCandidate.amountCents)}
            </p>
          </div>
          <button type="button" className={btnAccent} disabled={busy} onClick={() => onLink(onlyCandidate.id)}>
            {t("link")}
          </button>
        </div>
      ) : accountId && movement.candidates.length ? (
        <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <SearchableSelect
            label={t("transaction")}
            value={candidateId}
            onChange={setSelection}
            disabled={busy}
            options={movement.candidates.map((candidate) => ({
              value: candidate.id,
              label: candidate.description,
              sublabel: `${day(candidate.day)} · ${currency(candidate.amountCents)}`,
            }))}
          />
          <button
            type="button"
            className={btnAccent}
            disabled={busy || !candidateId}
            onClick={() => onLink(candidateId)}
          >
            {t("link")}
          </button>
        </div>
      ) : accountId ? (
        <p className="text-xs text-muted">{t("noCandidate")}</p>
      ) : null}
    </li>
  );
}

export function PluggyInvestmentMovements({
  holdingId,
  name,
  onClose,
}: {
  holdingId: string;
  name: string;
  onClose: () => void;
}) {
  const t = useTranslations("pluggyPositions.movements");
  const tPositions = useTranslations("pluggyPositions");
  const format = useFormatter();
  const [result, setResult] = useState<Result | null>(null);
  const [initialLoadFailed, setInitialLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visible, setVisible] = useState(VISIBLE_MOVEMENTS);
  const [visibleSaved, setVisibleSaved] = useState(VISIBLE_MOVEMENTS);
  const [busy, startUpdate] = useTransition();
  const data = result?.ok ? result.data : null;

  useEffect(() => {
    let active = true;
    loadPluggyInvestmentMovements({ holdingId }).then(
      (value) => {
        if (active) setResult(value);
      },
      () => {
        if (active) setInitialLoadFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [holdingId]);

  function update(loadAccount: string | undefined, operation?: () => Promise<MutationResult>) {
    if (busy) return;
    setError(null);
    startUpdate(async () => {
      try {
        const response = await operation?.();
        if (response && !response.ok) setError(response.error);
        const next = await loadPluggyInvestmentMovements({ holdingId, accountId: loadAccount });
        setInitialLoadFailed(false);
        if (next.ok || !data) setResult(next);
        else if (!response || response.ok) setError(next.error);
      } catch {
        setError(t(operation ? "errors.save" : "errors.load"));
      }
    });
  }

  return (
    <Modal title={t("title")} description={name} onClose={onClose} busy={busy} wide>
      <div className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="max-w-xs text-sm text-muted">{t("help")}</p>
          {(data?.canRefresh || initialLoadFailed || (result && !result.ok)) && (
            <button
              type="button"
              className={btn}
              disabled={busy}
              onClick={() =>
                update(
                  data?.accountId ?? undefined,
                  data?.canRefresh ? () => refreshPluggyInvestmentMovements({ holdingId }) : undefined,
                )
              }
            >
              <Icon name="refresh" size={15} />
              {t(busy ? "busy" : data?.canRefresh ? "refresh" : "retry")}
            </button>
          )}
        </div>

        {!result && !initialLoadFailed && (
          <p role="status" className="text-sm text-muted">
            {t("loading")}
          </p>
        )}
        {(error || initialLoadFailed || (result && !result.ok)) && (
          <p role="alert" className="text-sm text-neg">
            {error ?? (result && !result.ok ? result.error : t("errors.load"))}
          </p>
        )}

        {data?.checkedAt && (
          <p className="text-xs text-muted">
            {tPositions("lastChecked", {
              stamp: format.dateTime(new Date(data.checkedAt), {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "America/Sao_Paulo",
              }),
            })}
          </p>
        )}
        {data?.availability === "partial" && (
          <p role="status" className="text-sm text-muted">
            {t("partial")}
          </p>
        )}
        {data?.canRefresh && data.movements.length === 0 && data.availability !== "partial" && (
          <p className="rounded-field bg-surface-2 p-3 text-sm text-muted">
            {t(data.availability === "empty" ? "firstFetch" : "empty")}
          </p>
        )}
        {data && data.movements.length > 0 && (
          <>
            {data.accounts.length > 0 ? (
              <SearchableSelect
                label={t("account")}
                value={data.accountId ?? ""}
                onChange={(value) => {
                  setVisible(VISIBLE_MOVEMENTS);
                  update(value);
                }}
                disabled={busy}
                options={data.accounts.map(({ id, name, linked }) => ({
                  value: id,
                  label: name,
                  sublabel: linked ? t("linkedAccount") : undefined,
                }))}
              />
            ) : (
              <p className="text-sm text-muted">{t("noAccount")}</p>
            )}
            <ul className="grid min-w-0 divide-y divide-border rounded-field border border-border">
              {data.movements.slice(0, visible).map((movement) => (
                <MovementRow
                  key={`${data.accountId}-${movement.id}-${movement.version}`}
                  holdingId={holdingId}
                  movement={movement}
                  accountId={data.accountId}
                  busy={busy}
                  onLink={(transactionId) =>
                    update(data.accountId ?? undefined, () =>
                      linkPluggyInvestmentMovement({
                        holdingId,
                        movementId: movement.id,
                        version: movement.version,
                        transactionId,
                        accountId: data.accountId ?? undefined,
                      }),
                    )
                  }
                  onUnlink={(transactionId) =>
                    update(data.accountId ?? undefined, () =>
                      unlinkPluggyInvestmentMovement({
                        holdingId,
                        movementId: movement.id,
                        version: movement.version,
                        transactionId,
                      }),
                    )
                  }
                />
              ))}
            </ul>
            {data.movements.length > visible && (
              <button
                type="button"
                className={`${btn} justify-self-start`}
                onClick={() => setVisible(visible + VISIBLE_MOVEMENTS)}
              >
                {t("showMore")}
              </button>
            )}
          </>
        )}
        {data && data.savedMatches.length > 0 && (
          <section className="grid min-w-0 gap-2">
            <h3 className="text-sm font-semibold">{t("savedMatches")}</h3>
            <ul className="grid min-w-0 divide-y divide-border rounded-field border border-border">
              {data.savedMatches
                .slice(0, visibleSaved)
                .map(({ id, transactionId, description, day, accountName, amountCents, holdingName }) => (
                  <li key={id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold wrap-anywhere">{description}</p>
                      <p className="text-xs wrap-anywhere text-muted">
                        {accountName} · {holdingName} ·{" "}
                        {format.dateTime(new Date(day), { dateStyle: "medium", timeZone: "UTC" })}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Money value={amountCents / 100} size={16} />
                      <button
                        type="button"
                        className={btn}
                        disabled={busy}
                        onClick={() =>
                          update(data.accountId ?? undefined, () =>
                            unlinkSavedPluggyInvestmentMovement({ holdingId, id, transactionId }),
                          )
                        }
                      >
                        {t("unlink")}
                      </button>
                    </div>
                  </li>
                ))}
            </ul>
            {data.savedMatches.length > visibleSaved && (
              <button
                type="button"
                className={`${btn} justify-self-start`}
                onClick={() => setVisibleSaved(visibleSaved + VISIBLE_MOVEMENTS)}
              >
                {t("showMoreMatches")}
              </button>
            )}
          </section>
        )}
        {data && !data.canRefresh && data.savedMatches.length === 0 && (
          <p className="rounded-field bg-surface-2 p-3 text-sm text-muted">{t("noSavedMatches")}</p>
        )}
      </div>
    </Modal>
  );
}
