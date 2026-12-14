"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { useToast } from "@/components/ui/ToastProvider";
import { previewPluggySyncUndo, undoPluggySyncRun } from "@/lib/actions/pluggy-sync-undo";
import { btn } from "@/lib/ui";

type Preview = Extract<Awaited<ReturnType<typeof previewPluggySyncUndo>>, { ok: true }>["data"];
type UndoRow = Preview["rows"][number];
type Kind = UndoRow["kind"];

const kinds: Kind[] = ["bank", "card"];
const groupPageSize = 12;
const confirmStyle =
  "inline-flex min-h-10 cursor-pointer items-center justify-center rounded-full bg-neg px-4 py-2 text-center text-sm font-semibold text-white hover:brightness-110 focus-visible:outline-2 focus-visible:outline-neg disabled:cursor-not-allowed disabled:opacity-55";

function UndoRows({
  kind,
  rows,
  selected,
  onToggle,
}: {
  kind: Kind;
  rows: UndoRow[];
  selected: ReadonlySet<string>;
  onToggle: (key: string) => void;
}) {
  const t = useTranslations("pluggyHistory.undo");
  const format = useFormatter();
  const [limit, setLimit] = useState(groupPageSize);

  return (
    <section className="min-w-0 rounded-field border border-border">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-3 py-2.5">
        <h3 className="text-sm font-semibold">{t(`kind.${kind}`)}</h3>
        <p className="text-xs text-muted">
          {t("selectedCount", { count: rows.filter((row) => selected.has(row.key)).length })}
        </p>
      </div>
      <ul className="divide-y divide-border px-3">
        {rows.slice(0, limit).map((row) => {
          const date = new Date(`${row.date}T00:00:00Z`);
          const details = (
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="min-w-0 flex-1 text-sm font-semibold wrap-anywhere">{row.description}</span>
                <Money value={row.amountCents / 100} size={14} />
              </span>
              <span className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted">
                {Number.isFinite(date.getTime()) && (
                  <time dateTime={row.date}>{format.dateTime(date, { dateStyle: "medium", timeZone: "UTC" })}</time>
                )}
                <span className={row.eligible ? undefined : "font-semibold text-warn"}>
                  {row.eligible
                    ? t(`effect.${row.status}`)
                    : t(row.reason ? `block.${row.reason}` : "block.unverified")}
                </span>
              </span>
            </span>
          );
          return (
            <li key={row.key} className="py-3">
              {row.eligible ? (
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 accent-accent focus-visible:outline-2 focus-visible:outline-accent"
                    checked={selected.has(row.key)}
                    onChange={() => onToggle(row.key)}
                  />
                  {details}
                </label>
              ) : (
                <div className="flex items-start gap-3">
                  <span aria-hidden="true" className="mt-0.5 text-warn">
                    <Icon name="help" size={16} />
                  </span>
                  {details}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {limit < rows.length && (
        <div className="border-t border-border px-3 py-2">
          <button type="button" className={btn} onClick={() => setLimit((value) => value + groupPageSize)}>
            {t("moreRows")}
          </button>
        </div>
      )}
    </section>
  );
}

function UndoConfirmation({ rows }: { rows: UndoRow[] }) {
  const t = useTranslations("pluggyHistory.undo");

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {kinds.map((kind) => {
        const items = rows.filter((row) => row.kind === kind);
        if (!items.length) return null;
        const removed = items.filter((row) => row.status === "created").length;
        const effectCents = items.reduce((total, row) => total + row.effectCents, 0);
        const showEffect = removed > 0 && Number.isSafeInteger(effectCents) && (kind === "bank" || effectCents < 0);
        return (
          <section key={kind} className="rounded-field bg-surface-2 p-3">
            <h4 className="text-sm font-semibold">{t(`kind.${kind}`)}</h4>
            <ul className="mt-1 grid gap-1 text-sm text-muted">
              {removed > 0 && <li>{t("willRemove", { count: removed })}</li>}
              {items.length > removed && <li>{t("willDetach", { count: items.length - removed })}</li>}
            </ul>
            {showEffect && (
              <dl className="mt-2 border-t border-border pt-2">
                <dt className="text-xs text-muted">{t(kind === "bank" ? "balanceEffect" : "invoiceReduction")}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                  {kind === "bank" && effectCents > 0 && "+"}
                  <Money value={(kind === "bank" ? effectCents : -effectCents) / 100} size={15} />
                </dd>
              </dl>
            )}
          </section>
        );
      })}
    </div>
  );
}

function UndoDialog({ runId, onClose }: { runId: string; onClose: () => void }) {
  const t = useTranslations("pluggyHistory.undo");
  const tc = useTranslations("common.actions");
  const toast = useToast();
  const router = useRouter();
  const stageHeading = useRef<HTMLHeadingElement>(null);
  const inFlight = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<{ text: string; stale: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    void previewPluggySyncUndo(runId)
      .then((response) => {
        if (!active) return;
        if (response.ok) setPreview(response.data);
        else setFailure({ text: response.error, stale: false });
      })
      .catch(() => {
        if (active) setFailure({ text: t("errors.failed"), stale: false });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt, runId, t]);

  useEffect(() => {
    if (confirming) stageHeading.current?.focus();
  }, [confirming]);

  const eligible = preview?.reason ? [] : (preview?.rows.filter((row) => row.eligible) ?? []);
  const selectedRows = eligible.filter((row) => selected.has(row.key));
  const allSelected = eligible.length > 0 && selectedRows.length === eligible.length;

  function toggle(key: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function reload() {
    setLoading(true);
    setPreview(null);
    setSelected(new Set());
    setFailure(null);
    setConfirming(false);
    setAttempt((value) => value + 1);
  }

  async function confirmUndo() {
    if (inFlight.current || !preview || !selectedRows.length || failure?.stale) return;
    inFlight.current = true;
    setSaving(true);
    setFailure(null);
    try {
      const response = await undoPluggySyncRun({
        runId,
        keys: selectedRows.map((row) => row.key),
        version: preview.version,
      });
      if (!response.ok) {
        setFailure({ text: response.error, stale: response.code === "stale" });
        return;
      }
      toast(t("success", { ...response.data }));
      onClose();
      router.refresh();
    } catch {
      setFailure({ text: t("errors.failed"), stale: false });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal
      title={t("title")}
      description={t(confirming ? "confirmationDescription" : "description")}
      wide
      busy={saving}
      onClose={onClose}
    >
      <div className="grid gap-3">
        {loading && (
          <p role="status" className="text-sm text-muted">
            {t("loading")}
          </p>
        )}
        {confirming ? (
          <>
            <h3
              ref={stageHeading}
              tabIndex={-1}
              className="text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent"
            >
              {t("confirmationTitle")}
            </h3>
            <UndoConfirmation rows={selectedRows} />
            <p className="text-xs leading-relaxed text-muted">{t("futureSyncs")}</p>
          </>
        ) : (
          preview && (
            <>
              {preview.reason && (
                <p className="rounded-field bg-surface-2 p-3 text-sm text-muted">{t(`runBlock.${preview.reason}`)}</p>
              )}
              {eligible.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold" aria-live="polite">
                    {t("selectedCount", { count: selectedRows.length })}
                  </p>
                  <button
                    type="button"
                    className={btn}
                    onClick={() => setSelected(allSelected ? new Set() : new Set(eligible.map((row) => row.key)))}
                  >
                    {t(allSelected ? "clearSelection" : "selectAll")}
                  </button>
                </div>
              )}
              {kinds.map((kind) => {
                const rows = preview.rows.filter((row) => row.kind === kind);
                return rows.length > 0 ? (
                  <UndoRows key={kind} kind={kind} rows={rows} selected={selected} onToggle={toggle} />
                ) : null;
              })}
            </>
          )
        )}
        {failure && (
          <p role="alert" className="rounded-field bg-neg-soft p-3 text-sm text-neg">
            {failure.text}
          </p>
        )}
      </div>
      <div className="sticky bottom-0 mt-4 flex flex-wrap justify-end gap-2 border-t border-border bg-surface pt-3 pb-1">
        <button
          type="button"
          className={btn}
          disabled={saving}
          onClick={() => {
            if (confirming) {
              setConfirming(false);
              if (!failure?.stale) setFailure(null);
            } else {
              onClose();
            }
          }}
        >
          {tc(confirming ? "back" : "close")}
        </button>
        {failure && (failure.stale || !preview) ? (
          <button type="button" className={btn} onClick={reload}>
            {t("reload")}
          </button>
        ) : confirming ? (
          <button type="button" className={confirmStyle} disabled={saving} onClick={() => void confirmUndo()}>
            {t(saving ? "confirming" : "confirm")}
          </button>
        ) : eligible.length > 0 ? (
          <button
            type="button"
            className={btn}
            disabled={selectedRows.length === 0}
            onClick={() => setConfirming(true)}
          >
            {t("continue")}
          </button>
        ) : null}
      </div>
    </Modal>
  );
}

export function PluggySyncUndo({ runId }: { runId: string }) {
  const t = useTranslations("pluggyHistory.undo");
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className={btn} onClick={() => setOpen(true)}>
        <Icon name="repeat" size={15} />
        {t("title")}
      </button>
      {open && <UndoDialog runId={runId} onClose={() => setOpen(false)} />}
    </>
  );
}
