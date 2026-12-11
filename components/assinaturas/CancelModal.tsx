"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { DatePicker } from "@/components/ui/DatePicker";
import { useToast } from "@/components/ui/ToastProvider";
import { cancelSubscription } from "@/lib/actions/subscriptions";
import type { Locale } from "@/i18n/config";
import { todayIso } from "@/lib/dates";
import { fullDate } from "@/lib/subscription-schedule";
import type { SubscriptionDTO } from "@/lib/subscriptions";
import { btn, btnAccent } from "@/lib/ui";

interface CancelModalProps {
  subscription: SubscriptionDTO;
  onClose: () => void;
}

export function CancelModal({ subscription, onClose }: CancelModalProps) {
  const router = useRouter();
  const t = useTranslations("subscriptions.cancel");
  const tc = useTranslations("common");
  const locale = useLocale() as Locale;
  const toast = useToast();
  const today = todayIso();
  const [keepAccess, setKeepAccess] = useState(subscription.nextChargeDate >= today);
  const [accessUntil, setAccessUntil] = useState(
    subscription.nextChargeDate >= today ? subscription.nextChargeDate : today,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    if (keepAccess && (!accessUntil || accessUntil < today)) {
      setError(t("pickDate"));
      return;
    }
    setError(null);
    setPending(true);
    try {
      await cancelSubscription(subscription.id, keepAccess ? accessUntil : null);
      toast(keepAccess ? t("doneWithAccess", { date: fullDate(accessUntil, locale) }) : t("done"));
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("failed"));
      setPending(false);
    }
  };

  const option = (checked: boolean) =>
    `flex cursor-pointer items-start gap-3 rounded-field border px-3.5 py-3 transition-colors ${checked ? "border-accent bg-accent-soft" : "border-border bg-surface hover:bg-surface-hover"}`;

  return (
    <Modal
      title={t("title", { name: subscription.name })}
      description={t("description")}
      onClose={onClose}
      busy={pending}
    >
      <fieldset disabled={pending} className="flex flex-col gap-2.5">
        <legend className="mb-2 text-[13px] font-semibold text-muted">{t("question")}</legend>
        <label className={option(keepAccess)}>
          <input
            type="radio"
            name="cancel-mode"
            checked={keepAccess}
            onChange={() => setKeepAccess(true)}
            className="mt-0.5 size-4 shrink-0 accent-accent"
          />
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-semibold text-text">{t("keepAccess")}</span>
            <span className="mt-0.5 block text-xs text-muted">{t("keepAccessHint")}</span>
            {keepAccess && (
              <span className="mt-2.5 flex max-w-52">
                <DatePicker
                  ariaLabel={t("accessUntilLabel")}
                  value={accessUntil}
                  onChange={setAccessUntil}
                  min={today}
                  clearable
                />
              </span>
            )}
          </span>
        </label>
        <label className={option(!keepAccess)}>
          <input
            type="radio"
            name="cancel-mode"
            checked={!keepAccess}
            onChange={() => setKeepAccess(false)}
            className="mt-0.5 size-4 shrink-0 accent-accent"
          />
          <span className="min-w-0 text-sm">
            <span className="block font-semibold text-text">{t("noAccess")}</span>
            <span className="mt-0.5 block text-xs text-muted">{t("noAccessHint")}</span>
          </span>
        </label>
      </fieldset>

      {error && (
        <div className="mt-3 rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg" role="alert">
          {error}
        </div>
      )}

      <div className="mt-4 flex items-center justify-end gap-2.25 border-t border-border pt-4">
        <button type="button" className={btn} onClick={onClose} disabled={pending}>
          {tc("actions.back")}
        </button>
        <button type="button" className={`${btnAccent} disabled:opacity-65`} onClick={confirm} disabled={pending}>
          {t("confirm")}
        </button>
      </div>
    </Modal>
  );
}
