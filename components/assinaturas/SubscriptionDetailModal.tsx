"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { useToast } from "@/components/ui/ToastProvider";
import { deleteCharge, setCancelReminder } from "@/lib/actions/subscriptions";
import type { Locale } from "@/i18n/config";
import { fmt } from "@/lib/format";
import { billingRule, fullDate, intervalLabel, relativeDays } from "@/lib/subscription-schedule";
import type { SubscriptionDTO } from "@/lib/subscriptions";
import { btn, btnAccent, iconBtn } from "@/lib/ui";
import { useIntroBadge } from "./badges";

interface SubscriptionDetailModalProps {
  subscription: SubscriptionDTO;
  onClose: () => void;
  onCharge: () => void;
  onEdit: () => void;
  onCancel: () => void;
  onReactivate: () => void;
  onDelete: () => void;
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.25">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="min-w-0 text-right text-[13.5px] font-semibold wrap-break-word text-text">{children}</dd>
    </div>
  );
}

export function SubscriptionDetailModal({
  subscription: s,
  onClose,
  onCharge,
  onEdit,
  onCancel,
  onReactivate,
  onDelete,
}: SubscriptionDetailModalProps) {
  const router = useRouter();
  const t = useTranslations("subscriptions.detail");
  const ts = useTranslations("subscriptions");
  const tc = useTranslations("common");
  const locale = useLocale() as Locale;
  const introBadge = useIntroBadge();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = s.status === "ACTIVE";
  const badge = introBadge(s);

  const run = async (action: () => Promise<void>, message: string) => {
    setError(null);
    setPending(true);
    try {
      await action();
      toast(message);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : ts("saveFailed"));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal title={s.name} description={s.plan ?? undefined} onClose={onClose} busy={pending} wide>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Money value={s.amount} size={30} weight={450} display dimOpacity={0.45} />
            <div className="mt-1 text-[13px] text-muted">
              {intervalLabel(s.intervalUnit, s.intervalCount, locale)} ·{" "}
              {t("perMonthAverage", { amount: fmt(s.monthly) })}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {!active && s.hasAccess && (
              <span className="rounded-md border border-dashed border-border-strong px-2 py-1 text-xs font-bold text-muted">
                {t("canceledAccessUntil", { date: fullDate(s.accessUntil!, locale) })}
              </span>
            )}
            {!active && !s.hasAccess && (
              <span className="rounded-md bg-surface-2 px-2 py-1 text-xs font-bold text-muted">
                {t("canceledOn", { date: fullDate(s.canceledAt!, locale) })}
              </span>
            )}
            {active && badge && (
              <span className={`rounded-md px-2 py-1 text-xs font-bold ${badge.className}`}>{badge.label}</span>
            )}
            {active && s.cancelReminder && (
              <span className="rounded-md bg-warn-soft px-2 py-1 text-xs font-bold text-warn">{t("forCancel")}</span>
            )}
          </div>
        </div>

        <dl className="divide-y divide-border rounded-field border border-border px-3.5">
          {active && (
            <InfoRow label={t("nextCharge")}>
              <span className={s.overdue ? "text-warn" : undefined}>
                {fullDate(s.nextChargeDate, locale)} · {relativeDays(s.daysUntil, locale)}
              </span>
              <span className="block text-xs font-medium text-muted">
                {s.nextAmount === 0 ? t("noCost") : fmt(s.nextAmount)}
              </span>
            </InfoRow>
          )}
          <InfoRow label={t("rule")}>{billingRule(s.intervalUnit, s.billingDay, s.nextChargeDate, locale)}</InfoRow>
          <InfoRow label={t("paidWith")}>{s.cardName ?? s.accountName ?? t("notSet")}</InfoRow>
          <InfoRow label={t("category")}>{s.categoryName ?? ts("uncategorized")}</InfoRow>
          <InfoRow label={t("totalPaid")}>{fmt(s.totalPaid)}</InfoRow>
          {s.notes && <InfoRow label={t("notes")}>{s.notes}</InfoRow>}
        </dl>

        {active && (
          <label className="flex cursor-pointer items-center gap-3 rounded-field border border-border bg-surface-2 px-3.5 py-3">
            <input
              type="checkbox"
              checked={s.cancelReminder}
              disabled={pending}
              onChange={(event) => {
                const value = event.target.checked;
                run(() => setCancelReminder(s.id, value), value ? t("markedToCancel") : t("removedFromToCancel"));
              }}
              className="size-4 shrink-0 accent-accent"
            />
            <span className="text-sm font-semibold text-text">{t("wantToCancel")}</span>
          </label>
        )}

        <section>
          <h3 className="mb-2 text-[13px] font-semibold text-muted">{t("history")}</h3>
          {s.charges.length === 0 ? (
            <p className="rounded-field bg-surface-2 px-3.5 py-3 text-sm text-faint">{t("noCharges")}</p>
          ) : (
            <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-field border border-border">
              {s.charges.map((charge) => (
                <li key={charge.id} className="group flex items-center gap-3 px-3.5 py-2.5">
                  <span className="text-faint">
                    <Icon
                      name={charge.linkedKind === "card" ? "card" : charge.linkedKind ? "wallet" : "check"}
                      size={16}
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold text-text">{fullDate(charge.dueDate, locale)}</div>
                    <div className="truncate text-xs text-muted">{charge.linkedLabel ?? t("noLinked")}</div>
                  </div>
                  <span className="text-[13.5px] font-semibold text-text tabular-nums">{fmt(charge.amount)}</span>
                  <button
                    type="button"
                    disabled={pending}
                    title={t("removeCharge")}
                    aria-label={t("removeChargeOf", { date: fullDate(charge.dueDate, locale) })}
                    onClick={() => run(() => deleteCharge(charge.id), t("chargeRemoved"))}
                    className="flex size-8 cursor-pointer items-center justify-center rounded-field text-faint transition hover:bg-surface-hover hover:text-neg focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {error && (
          <div className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg" role="alert">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.25 border-t border-border pt-4">
          <button
            type="button"
            className={`${iconBtn} hover:text-neg`}
            onClick={onDelete}
            disabled={pending}
            title={t("deleteSubscription")}
            aria-label={t("deleteSubscription")}
          >
            <Icon name="trash" size={16} />
          </button>
          {active ? (
            <button type="button" className={btn} onClick={onCancel} disabled={pending}>
              {t("cancelSubscription")}
            </button>
          ) : null}
          <div className="flex-1" />
          <button type="button" className={btn} onClick={onEdit} disabled={pending}>
            <Icon name="edit" size={15} />
            {tc("actions.edit")}
          </button>
          {active ? (
            <button type="button" className={btnAccent} onClick={onCharge} disabled={pending}>
              <Icon name="check" size={15} />
              {t("recordCharge")}
            </button>
          ) : (
            <button type="button" className={btnAccent} onClick={onReactivate} disabled={pending}>
              <Icon name="repeat" size={15} />
              {t("reactivate")}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
