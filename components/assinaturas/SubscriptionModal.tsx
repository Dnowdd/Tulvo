"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { MerchantSelect } from "@/components/merchants/MerchantSelect";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { DatePicker } from "@/components/ui/DatePicker";
import { Modal } from "@/components/ui/Modal";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { Segmented } from "@/components/ui/Segmented";
import { useToast } from "@/components/ui/ToastProvider";
import {
  createSubscription,
  reactivateSubscription,
  updateSubscription,
  type SubscriptionInput,
} from "@/lib/actions/subscriptions";
import type { Locale } from "@/i18n/config";
import { todayIso } from "@/lib/dates";
import { fmt } from "@/lib/format";
import type { MerchantDTO } from "@/lib/merchants/types";
import type { CardOption } from "@/lib/statement-options";
import type { RecurrenceSuggestion } from "@/lib/subscription-recurrence";
import { fullDate, intervalLabel, type IntervalUnit, type IntroKind } from "@/lib/subscription-schedule";
import type { SubscriptionDTO } from "@/lib/subscriptions";
import { btn, btnAccent, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 w-full flex-1 bg-transparent text-sm font-medium text-text outline-none placeholder:text-faint";

export interface SubscriptionCategory {
  id: string;
  name: string;
  hue: number;
}

export interface SubscriptionAccount {
  id: string;
  name: string;
  bank: string;
}

interface SubscriptionModalProps {
  mode: "new" | "edit" | "reactivate";
  subscription: SubscriptionDTO | null;
  suggestion?: RecurrenceSuggestion & { merchant: MerchantDTO | null };
  suggestedAmountCents?: number;
  categories: SubscriptionCategory[];
  accounts: SubscriptionAccount[];
  cards: CardOption[];
  onClose: () => void;
}

function addMonthIso(iso: string) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 10);
}

export function SubscriptionModal({
  mode,
  subscription,
  suggestion,
  suggestedAmountCents,
  categories,
  accounts,
  cards,
  onClose,
}: SubscriptionModalProps) {
  const router = useRouter();
  const t = useTranslations("subscriptions.form");
  const ts = useTranslations("subscriptions");
  const tr = useTranslations("subscriptions.recurrence");
  const tc = useTranslations("common");
  const locale = useLocale() as Locale;
  const unitOptions = [
    { value: "MONTH", label: t("units.MONTH") },
    { value: "YEAR", label: t("units.YEAR") },
    { value: "WEEK", label: t("units.WEEK") },
  ] as const;
  const introOptions = [
    { value: "NONE", label: t("intro.NONE") },
    { value: "FREE", label: t("intro.FREE") },
    { value: "PREPAID", label: t("intro.PREPAID") },
    { value: "DISCOUNT", label: t("intro.DISCOUNT") },
  ] as const;
  const paymentOptions = [
    { value: "none", label: t("payment.none") },
    { value: "card", label: t("payment.card") },
    { value: "account", label: t("payment.account") },
  ] as const;
  const toast = useToast();
  const today = todayIso();
  const s = subscription;
  const [name, setName] = useState(s?.name ?? suggestion?.name.slice(0, 60) ?? "");
  const [plan, setPlan] = useState(s?.plan ?? "");
  const [merchant, setMerchant] = useState<MerchantDTO | null>(s?.merchant ?? suggestion?.merchant ?? null);
  const suggestedAmount = suggestedAmountCents ?? suggestion?.amountCents;
  const [amount, setAmount] = useState(
    suggestedAmount !== undefined ? (suggestedAmount / 100).toFixed(2) : (s?.amount.toFixed(2) ?? ""),
  );
  const [unit, setUnit] = useState<IntervalUnit>(s?.intervalUnit ?? suggestion?.intervalUnit ?? "MONTH");
  const [count, setCount] = useState(String(s?.intervalCount ?? suggestion?.intervalCount ?? 1));
  const keepIntro = mode !== "reactivate" && s?.introKind && s.introEndsAt && s.introEndsAt >= today;
  const [intro, setIntro] = useState<IntroKind | "NONE">(keepIntro ? s!.introKind! : "NONE");
  const [introAmount, setIntroAmount] = useState(keepIntro && s?.introAmount != null ? s.introAmount.toFixed(2) : "");
  const [introEndsAt, setIntroEndsAt] = useState(keepIntro ? s!.introEndsAt! : addMonthIso(today));
  const [nextChargeDate, setNextChargeDate] = useState(
    s && (mode !== "reactivate" || s.nextChargeDate >= today)
      ? s.nextChargeDate
      : (suggestion?.estimatedNextDay ?? today),
  );
  const suggestedCategory = categories.find(({ id }) => id === suggestion?.categoryId);
  const [categoryId, setCategoryId] = useState(s?.categoryId ?? suggestedCategory?.id ?? "");
  const suggestedCard = suggestion?.sourceKind === "card" ? suggestion.sourceId : null;
  const suggestedAccount = suggestion?.sourceKind === "bank" ? suggestion.sourceId : null;
  const [payment, setPayment] = useState<SubscriptionInput["payment"]>(
    (s?.cardId || suggestedCard) && cards.length
      ? "card"
      : (s?.accountId || suggestedAccount) && accounts.length
        ? "account"
        : cards.length
          ? "card"
          : "none",
  );
  const [cardId, setCardId] = useState(s?.cardId ?? suggestedCard ?? cards[0]?.id ?? "");
  const [accountId, setAccountId] = useState(s?.accountId ?? suggestedAccount ?? accounts[0]?.id ?? "");
  const [cancelReminder, setCancelReminder] = useState(mode === "reactivate" ? false : (s?.cancelReminder ?? false));
  const [notes, setNotes] = useState(s?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const value = Number(amount.replace(",", ".")) || 0;
  const countValue = Math.max(1, Math.min(36, Math.round(Number(count) || 1)));
  const startsLater = intro === "FREE" || intro === "PREPAID";
  const firstCharge = startsLater ? introEndsAt : nextChargeDate;

  const title = mode === "new" ? t("titleNew") : mode === "edit" ? t("titleEdit") : t("titleReactivate");
  const description = suggestion
    ? tr("reviewDraft")
    : suggestedAmountCents !== undefined
      ? tr("reviewPriceDraft")
      : mode === "reactivate"
        ? t("descriptionReactivate")
        : t("descriptionDefault");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setError(null);
    if (!firstCharge) {
      setError(t("dateRequired"));
      return;
    }
    const data: SubscriptionInput = {
      name,
      plan,
      categoryId,
      amount: value,
      intervalUnit: unit,
      intervalCount: countValue,
      nextChargeDate: firstCharge,
      billingDay:
        firstCharge === suggestion?.estimatedNextDay
          ? suggestion.billingDay
          : firstCharge === s?.nextChargeDate
            ? s.billingDay
            : undefined,
      introKind: intro === "NONE" ? null : intro,
      introAmount: intro === "DISCOUNT" ? Number(introAmount.replace(",", ".")) : null,
      introEndsAt: intro === "NONE" ? null : introEndsAt,
      payment,
      cardId,
      accountId,
      cancelReminder,
      notes,
      merchantId: merchant?.id ?? null,
    };
    setPending(true);
    try {
      if (mode === "new") await createSubscription(data);
      else if (mode === "edit") await updateSubscription(s!.id, data);
      else await reactivateSubscription(s!.id, data);
      toast(mode === "new" ? t("added") : mode === "edit" ? t("updated") : t("reactivated"));
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : ts("saveFailed"));
      setPending(false);
    }
  };

  return (
    <Modal title={title} description={description} onClose={onClose} busy={pending} wide>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} aria-busy={pending}>
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4 disabled:opacity-70">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={field}>
              <label className={fieldLabel} htmlFor="sub-name">
                {t("name")}
              </label>
              <div className={inputWrap}>
                <input
                  id="sub-name"
                  className={input}
                  placeholder={t("namePlaceholder")}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={60}
                  required
                />
              </div>
            </div>
            <div className={field}>
              <label className={fieldLabel} htmlFor="sub-plan">
                {t("plan")}
              </label>
              <div className={inputWrap}>
                <input
                  id="sub-plan"
                  className={input}
                  placeholder={t("planPlaceholder")}
                  value={plan}
                  onChange={(event) => setPlan(event.target.value)}
                  maxLength={60}
                />
              </div>
            </div>
          </div>
          <MerchantSelect value={merchant} onChange={setMerchant} description={name} />

          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
            <CurrencyInput
              id="sub-amount"
              label={t("amount")}
              value={amount}
              onValueChange={setAmount}
              min={0.01}
              required
            />
            <div className={field}>
              <span className={fieldLabel}>{t("every")}</span>
              <div className="flex items-center gap-2">
                <div className={`${inputWrap} w-18 flex-none`}>
                  <input
                    aria-label={t("quantity")}
                    className={`${input} text-center`}
                    type="number"
                    min={1}
                    max={36}
                    value={count}
                    onChange={(event) => setCount(event.target.value)}
                  />
                </div>
                <Segmented value={unit} options={unitOptions} onChange={setUnit} />
              </div>
              <span className="text-xs text-faint">
                {value > 0
                  ? `${fmt(value)} ${intervalLabel(unit, countValue, locale)}`
                  : intervalLabel(unit, countValue, locale)}
              </span>
            </div>
          </div>

          <div className={field}>
            <span className={fieldLabel}>{t("special")}</span>
            <div className="flex flex-wrap">
              <Segmented value={intro} options={introOptions} onChange={setIntro} />
            </div>
          </div>

          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
            {intro === "DISCOUNT" && (
              <CurrencyInput
                id="sub-intro-amount"
                label={t("introAmount")}
                value={introAmount}
                onValueChange={setIntroAmount}
                min={0}
                required
              />
            )}
            {intro !== "NONE" && (
              <div className={field}>
                <label className={fieldLabel} htmlFor="sub-intro-end">
                  {t(`introUntil.${intro}`)}
                </label>
                <DatePicker id="sub-intro-end" value={introEndsAt} onChange={setIntroEndsAt} required />
              </div>
            )}
            {!startsLater && (
              <div className={field}>
                <label className={fieldLabel} htmlFor="sub-next">
                  {t("nextCharge")}
                </label>
                <DatePicker id="sub-next" value={nextChargeDate} onChange={setNextChargeDate} required />
              </div>
            )}
          </div>
          {intro !== "NONE" && introEndsAt && (
            <p className="rounded-lg bg-accent-soft px-3 py-2.5 text-xs leading-relaxed text-accent-soft-text">
              {t(`introNote.${intro}`, { date: fullDate(introEndsAt, locale), amount: fmt(value) })}
            </p>
          )}

          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
            <SearchableSelect
              id="sub-category"
              label={t("category")}
              value={categoryId}
              options={categories.map((category) => ({
                value: category.id,
                label: category.name,
                hue: category.hue,
              }))}
              onChange={setCategoryId}
              emptyLabel={ts("uncategorized")}
            />
            <div className={field}>
              <span className={fieldLabel}>{t("paidWith")}</span>
              <Segmented
                value={payment}
                options={paymentOptions.filter(
                  (option) =>
                    (option.value !== "card" || cards.length > 0) &&
                    (option.value !== "account" || accounts.length > 0),
                )}
                onChange={setPayment}
              />
            </div>
          </div>
          {payment === "card" && cards.length > 0 && (
            <SearchableSelect
              id="sub-card"
              label={t("card")}
              value={cardId}
              options={cards.map((card) => ({
                value: card.id,
                label: card.name,
                sublabel: [card.brand, card.last4 ? `•••• ${card.last4}` : ""].filter(Boolean).join(" · "),
              }))}
              onChange={setCardId}
              required
            />
          )}
          {payment === "account" && accounts.length > 0 && (
            <SearchableSelect
              id="sub-account"
              label={t("account")}
              value={accountId}
              options={accounts.map((account) => ({ value: account.id, label: account.name, sublabel: account.bank }))}
              onChange={setAccountId}
              required
            />
          )}

          <label className="flex cursor-pointer items-start gap-3 rounded-field border border-border bg-surface-2 px-3.5 py-3">
            <input
              type="checkbox"
              checked={cancelReminder}
              onChange={(event) => setCancelReminder(event.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-accent"
            />
            <span className="min-w-0 text-sm">
              <span className="block font-semibold text-text">{t("wantToCancel")}</span>
              <span className="mt-0.5 block text-xs text-muted">{t("wantToCancelHint")}</span>
            </span>
          </label>

          <div className={field}>
            <label className={fieldLabel} htmlFor="sub-notes">
              {t("notes")}
            </label>
            <div className={`${inputWrap} h-auto py-2.5`}>
              <textarea
                id="sub-notes"
                className={`${input} min-h-14 resize-y`}
                placeholder={t("notesPlaceholder")}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={500}
              />
            </div>
          </div>
        </fieldset>

        {error && (
          <div className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg" role="alert">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.25 border-t border-border pt-4">
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {tc("actions.cancel")}
          </button>
          <button type="submit" className={`${btnAccent} disabled:opacity-65`} disabled={pending}>
            {pending && (
              <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            {mode === "new" ? t("submitNew") : mode === "edit" ? tc("actions.saveChanges") : t("submitReactivate")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
