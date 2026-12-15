"use client";

import { useCallback, useId, useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { DatePicker } from "@/components/ui/DatePicker";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { previewPluggyHistory } from "@/lib/actions/pluggy-history-preview";
import { stagePluggyHistoryPreview } from "@/lib/actions/pluggy-sync";
import { isoDay, parseDay } from "@/lib/dates";
import { pluggyCoverageLimits } from "@/lib/pluggy/statement-coverage";
import { requestedPluggySyncRange } from "@/lib/pluggy/sync-range";
import { btn, btnAccent, field, fieldLabel } from "@/lib/ui";

const historyPeriods = ["week", "month", "quarter", "halfYear", "custom"] as const;
const daysByPeriod = { week: 7, month: 30, quarter: 90, halfYear: 180 };
type Period = (typeof historyPeriods)[number];
type Preview = Extract<Awaited<ReturnType<typeof previewPluggyHistory>>, { ok: true }>["data"];
type StageResult = Extract<Awaited<ReturnType<typeof stagePluggyHistoryPreview>>, { ok: true }>["data"];

export function PluggyHistoricalPreview({
  linkId,
  sourceName,
  blocker,
  onClose,
  onStaged,
}: {
  linkId: string;
  sourceName: string;
  blocker?: "consult" | "initial";
  onClose: () => void;
  onStaged: (result: StageResult) => void;
}) {
  const t = useTranslations("pluggy.links.historyPreview");
  const tLinks = useTranslations("pluggy.links");
  const format = useFormatter();
  const fieldsId = useId();
  const [{ from: earliest, to: today }] = useState(() => pluggyCoverageLimits());
  const [period, setPeriod] = useState<Period>("month");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const focusPreview = useCallback((element: HTMLHeadingElement | null) => element?.focus(), []);
  const toDay = period === "custom" ? customEnd : today;
  const fromDay = (() => {
    if (period === "custom") return customStart;
    const start = parseDay(today);
    start.setUTCDate(start.getUTCDate() - daysByPeriod[period] + 1);
    return isoDay(start);
  })();
  const dateRange = requestedPluggySyncRange(fromDay, toDay);
  const dateLabel = (day: string) => format.dateTime(parseDay(day), { dateStyle: "medium", timeZone: "UTC" });

  function submit() {
    if (!dateRange || busy || (preview && (blocker || preview.partial || !preview.rowCount))) return;
    setError(null);
    startTransition(async () => {
      try {
        const selection = { id: linkId, fromDay, toDay };
        if (preview) {
          const result = await stagePluggyHistoryPreview({ ...selection, digest: preview.digest });
          if (result.ok) onStaged(result.data);
          else setError(result.error);
          return;
        }
        const result = await previewPluggyHistory(selection);
        if (result.ok) setPreview(result.data);
        else setError(result.error);
      } catch {
        setError(tLinks("requestFailed"));
      }
    });
  }

  function editPeriod() {
    setPreview(null);
    setError(null);
  }

  return (
    <Modal title={t("title")} description={t("description", { name: sourceName })} onClose={onClose} busy={busy} wide>
      <form
        className="grid min-w-0 gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {preview ? (
          <div className="grid min-w-0 gap-3">
            <div>
              <h3 tabIndex={-1} ref={focusPreview} className="text-sm font-semibold">
                {t("found", { count: preview.rowCount })}
              </h3>
              <p className="mt-1 text-sm text-muted">
                {t("range", { from: dateLabel(fromDay), to: dateLabel(toDay) })}
              </p>
            </div>
            {preview.rows.length > 0 && (
              <>
                {preview.rows.length < preview.rowCount && (
                  <p className="text-xs text-muted">{t("sample", { count: preview.rows.length })}</p>
                )}
                <div
                  tabIndex={0}
                  role="region"
                  aria-label={t("transactions")}
                  className="max-h-56 min-w-0 overflow-y-auto overscroll-contain rounded-field border border-border px-3 focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <ul className="divide-y divide-border">
                    {preview.rows.map((row, index) => (
                      <li
                        key={`${row.date}-${index}`}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2.5"
                      >
                        <div className="min-w-0 flex-1 basis-28">
                          <p className="text-sm font-medium wrap-anywhere">{row.description}</p>
                          <time dateTime={row.date} className="text-xs text-muted">
                            {dateLabel(row.date)}
                          </time>
                        </div>
                        <Money value={row.amountCents / 100} size={14} />
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}
            {preview.partial && <p className="rounded-field bg-warn-soft p-3 text-sm">{t("partial")}</p>}
            {blocker && <p className="text-sm text-muted">{t(`blocked.${blocker}`)}</p>}
            {!blocker && !preview.partial && preview.rowCount > 0 && (
              <p className="text-sm text-muted">{t("confirmHelp")}</p>
            )}
          </div>
        ) : (
          <fieldset disabled={busy} className="grid min-w-0 gap-3">
            <FieldSelect
              id={`${fieldsId}-period`}
              label={tLinks("historyPeriod.label")}
              value={period}
              options={historyPeriods.map((value) => ({ value, label: tLinks(`historyPeriod.${value}`) }))}
              onChange={(value) => {
                if (value === "custom" && !customEnd) {
                  setCustomStart(fromDay);
                  setCustomEnd(toDay);
                }
                setPeriod(value as Period);
                setError(null);
              }}
            />
            {period === "custom" && (
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className={field}>
                  <label className={fieldLabel} htmlFor={`${fieldsId}-start`}>
                    {t("start")}
                  </label>
                  <DatePicker
                    id={`${fieldsId}-start`}
                    value={customStart}
                    min={earliest}
                    max={customEnd || today}
                    disabled={busy}
                    onChange={setCustomStart}
                  />
                </div>
                <div className={field}>
                  <label className={fieldLabel} htmlFor={`${fieldsId}-end`}>
                    {t("end")}
                  </label>
                  <DatePicker
                    id={`${fieldsId}-end`}
                    value={customEnd}
                    min={customStart || earliest}
                    max={today}
                    disabled={busy}
                    onChange={setCustomEnd}
                  />
                </div>
              </div>
            )}
            {dateRange && (
              <p className="text-sm text-muted">{t("range", { from: dateLabel(fromDay), to: dateLabel(toDay) })}</p>
            )}
          </fieldset>
        )}
        {error && (
          <p role="alert" className="rounded-field bg-neg-soft p-3 text-sm text-neg">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {preview && (
            <button type="button" className={btn} disabled={busy} onClick={editPeriod}>
              {t("editPeriod")}
            </button>
          )}
          {(!preview || (!blocker && !preview.partial && preview.rowCount > 0)) && (
            <button type="submit" className={btnAccent} disabled={busy || !dateRange}>
              {preview ? t(busy ? "staging" : "stage") : t(busy ? "loading" : "preview")}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
