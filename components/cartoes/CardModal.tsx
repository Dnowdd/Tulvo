"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { archiveCreditCard, createCreditCard, updateCreditCard } from "@/lib/actions/cards";
import { ACCOUNT_HUES } from "@/lib/account-types";
import type { CreditCardDTO } from "@/lib/cards";
import { hueColor } from "@/lib/colors";
import { btn, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

interface CardModalProps {
  card: CreditCardDTO | null;
  onClose: () => void;
}

export function CardModal({ card, onClose }: CardModalProps) {
  const router = useRouter();
  const t = useTranslations("cards.modal");
  const tc = useTranslations("common");
  const [name, setName] = useState(card?.name ?? "");
  const [brand, setBrand] = useState(card?.brand ?? "");
  const [last4, setLast4] = useState(card?.last4 ?? "");
  const [creditLimit, setCreditLimit] = useState(card ? String(card.creditLimit) : "");
  const [closingDay, setClosingDay] = useState(card ? String(card.closingDay) : "1");
  const [dueDay, setDueDay] = useState(card ? String(card.dueDay) : "10");
  const [hue, setHue] = useState(card?.hue ?? ACCOUNT_HUES[0]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setPending(true);
    try {
      await action();
      router.refresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : tc("errors.generic"));
      setPending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const data = {
      name,
      brand,
      last4,
      creditLimit: Number(creditLimit.replace(",", ".")) || 0,
      closingDay: Number(closingDay),
      dueDay: Number(dueDay),
      hue,
    };
    run(() => (card ? updateCreditCard(card.id, data) : createCreditCard(data)));
  };

  const handleArchive = () => {
    if (!card || pending) return;
    if (!window.confirm(t("archiveConfirm", { name: card.name }))) return;
    run(() => archiveCreditCard(card.id));
  };

  return (
    <Modal title={card ? t("titleEdit") : t("titleNew")} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className="grid grid-cols-2 gap-3">
          <div className={field}>
            <label className={fieldLabel} htmlFor="card-name">
              <span>{t("name")}</span>
            </label>
            <div className={inputWrap}>
              <input
                className={input}
                id="card-name"
                placeholder={t("namePlaceholder")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={40}
              />
            </div>
          </div>
          <div className={field}>
            <label className={fieldLabel} htmlFor="card-brand">
              <span>{t("brand")}</span>
            </label>
            <div className={inputWrap}>
              <input
                className={input}
                id="card-brand"
                placeholder={t("brandPlaceholder")}
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                required
                maxLength={20}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <CurrencyInput
            id="card-limit"
            label={t("limit")}
            value={creditLimit}
            onValueChange={setCreditLimit}
            min={1}
            required
          />
          <div className={field}>
            <label className={fieldLabel} htmlFor="card-last4">
              <span>{t("last4")}</span>
            </label>
            <div className={inputWrap}>
              <input
                className={input}
                id="card-last4"
                placeholder="0000"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                value={last4}
                onChange={(e) => setLast4(e.target.value.replace(/\D/g, ""))}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className={field}>
            <label className={fieldLabel} htmlFor="card-closing">
              <span>{t("closingDay")}</span>
            </label>
            <div className={inputWrap}>
              <input
                className={`${input} tabular-nums`}
                id="card-closing"
                type="number"
                min="1"
                max="28"
                value={closingDay}
                onChange={(e) => setClosingDay(e.target.value)}
                required
              />
            </div>
          </div>
          <div className={field}>
            <label className={fieldLabel} htmlFor="card-due">
              <span>{t("dueDay")}</span>
            </label>
            <div className={inputWrap}>
              <input
                className={`${input} tabular-nums`}
                id="card-due"
                type="number"
                min="1"
                max="28"
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                required
              />
            </div>
          </div>
        </div>

        <div className={field}>
          <span className={fieldLabel}>
            <span>{t("color")}</span>
          </span>
          <div className="flex gap-2.5">
            {ACCOUNT_HUES.map((option) => (
              <button
                key={option}
                type="button"
                className={`size-7.5 cursor-pointer rounded-full transition hover:scale-110 ${hue === option ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : ""}`}
                style={{ background: hueColor(option) }}
                onClick={() => setHue(option)}
                title={t("colorTitle", { hue: option })}
              />
            ))}
          </div>
        </div>

        {error && (
          <div
            className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg"
            role="alert"
          >
            {error}
          </div>
        )}

        <div className="mt-1.5 flex items-center gap-2.25">
          {card && (
            <button type="button" className={`${btn} text-neg`} onClick={handleArchive} disabled={pending}>
              {t("archive")}
            </button>
          )}
          <div className="flex-1" />
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {tc("actions.cancel")}
          </button>
          <button
            type="submit"
            className="flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97] disabled:cursor-default disabled:opacity-65"
            disabled={pending}
          >
            {pending && (
              <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            {card ? tc("actions.save") : tc("actions.add")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
