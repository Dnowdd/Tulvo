"use client";

import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { loadStatementOrigin, type StatementOriginDto } from "@/lib/actions/statement-origin";
import { btn } from "@/lib/ui";

function OriginDate({ value }: { value: string | null }) {
  const t = useTranslations("extrato.provenance");
  const format = useFormatter();
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? (
    <time dateTime={value ?? undefined}>{format.dateTime(date, { dateStyle: "medium", timeStyle: "short" })}</time>
  ) : (
    t("unknownDate")
  );
}

export function StatementOriginDialog({
  id,
  kind,
  description,
  onClose,
}: {
  id: string;
  kind: "bank" | "card";
  description: string;
  onClose: () => void;
}) {
  const t = useTranslations("extrato.provenance");
  const closeText = useTranslations("common.actions");
  const [origin, setOrigin] = useState<StatementOriginDto | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadStatementOrigin({ id, kind })
      .then((response) => {
        if (!active) return;
        if (response.ok) setOrigin(response.data);
        else setError(response.error);
      })
      .catch(() => {
        if (active) setError(t("errors.failed"));
      });
    return () => {
      active = false;
    };
  }, [attempt, id, kind, t]);

  return (
    <Modal title={t("title")} description={description} onClose={onClose}>
      <div className="grid gap-4">
        {error ? (
          <div className="grid justify-items-start gap-2">
            <p role="alert" className="rounded-field bg-neg-soft px-3 py-2.5 text-sm text-neg">
              {error}
            </p>
            <button
              className={btn}
              type="button"
              onClick={() => {
                setError(null);
                setAttempt((value) => value + 1);
              }}
            >
              {t("retry")}
            </button>
          </div>
        ) : origin ? (
          <>
            <div className="rounded-field bg-surface-2 p-3.5">
              <dl className="grid grid-cols-1 gap-x-5 gap-y-2.5 min-[400px]:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted">{t("original")}</dt>
                  <dd className="mt-0.5 text-sm font-semibold">{t(`source.${origin.origin}`)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">{t("createdAt")}</dt>
                  <dd className="mt-0.5 text-sm font-semibold">
                    <OriginDate value={origin.createdAt} />
                  </dd>
                </div>
              </dl>
              {origin.origin === "unknown" && (
                <p className="mt-2.5 border-t border-border pt-2.5 text-xs leading-relaxed text-muted">{t("legacy")}</p>
              )}
            </div>
            <section>
              <h3 className="text-sm font-semibold">{t("reconciliations")}</h3>
              {origin.links.length ? (
                <ol className="mt-2 divide-y divide-border rounded-field border border-border px-3.5">
                  {origin.links.map((item, index) => (
                    <li key={`${item.source}:${item.linkedAt ?? ""}:${index}`} className="py-3">
                      <dl className="flex flex-wrap items-start justify-between gap-x-5 gap-y-1">
                        <div>
                          <dt className="sr-only">{t("reconciliationSource")}</dt>
                          <dd className="text-sm font-semibold">{t(`source.${item.source}`)}</dd>
                        </div>
                        <div>
                          <dt className="sr-only">{t("linkedAt")}</dt>
                          <dd className="text-xs text-muted">
                            <OriginDate value={item.linkedAt} />
                          </dd>
                        </div>
                        <div className="basis-full">
                          <dt className="sr-only">{t("reconciliationReason")}</dt>
                          <dd className="text-xs text-muted">
                            {t(item.reason ? `reason.${item.reason}` : "unknownReason")}
                          </dd>
                        </div>
                      </dl>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-1 text-sm text-muted">{t("empty")}</p>
              )}
            </section>
          </>
        ) : (
          <p role="status" className="text-sm text-muted">
            {t("loading")}
          </p>
        )}
        <div className="flex justify-end border-t border-border pt-3">
          <button className={btn} type="button" onClick={onClose}>
            {closeText("close")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
