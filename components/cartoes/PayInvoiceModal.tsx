"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { DatePicker } from "@/components/ui/DatePicker";
import { Money } from "@/components/ui/Money";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { payInvoice } from "@/lib/actions/cards";
import { todayIso } from "@/lib/dates";
import type { CreditCardDTO } from "@/lib/cards";
import type { AccountOption } from "@/lib/transactions";
import { btn, field, fieldLabel, link } from "@/lib/ui";

interface PayInvoiceModalProps {
  card: CreditCardDTO;
  accounts: AccountOption[];
  onClose: () => void;
}

export function PayInvoiceModal({ card, accounts, onClose }: PayInvoiceModalProps) {
  const router = useRouter();
  const t = useTranslations("cards.pay");
  const tc = useTranslations("common");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [date, setDate] = useState(todayIso());
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (accounts.length === 0) {
    return (
      <Modal title={t("title")} onClose={onClose}>
        <p className="text-sm leading-relaxed text-muted">{t("needAccount")}</p>
        <Link className={`${link} mt-3 self-start`} href="/contas">
          {t("createAccount")}
        </Link>
      </Modal>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      const result = await payInvoice(card.id, accountId, date, card.openAmount);
      router.refresh();
      if (result.ok) onClose();
      else {
        setError(result.error);
        setPending(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : tc("errors.generic"));
      setPending(false);
      router.refresh();
    }
  };

  const accountOptions = accounts.map((a) => ({ value: a.id, label: a.name, sublabel: a.bank }));

  return (
    <Modal title={t("titleCard", { card: card.name })} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className="flex items-center justify-between rounded-field bg-surface-2 px-3.5 py-3">
          <span className="text-[13px] font-semibold text-muted">{t("openInvoice")}</span>
          <Money value={card.openAmount} size={18} weight={700} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <FieldSelect
            id="pay-account"
            label={t("payWith")}
            value={accountId}
            options={accountOptions}
            onChange={setAccountId}
            required
          />
          <div className={field}>
            <label className={fieldLabel} htmlFor="pay-date">
              <span>{t("date")}</span>
            </label>
            <DatePicker id="pay-date" value={date} onChange={setDate} required />
          </div>
        </div>

        <p className="text-[12.5px] leading-relaxed text-faint">
          {t.rich("note", {
            amount: () => <Money value={card.openAmount} size={12.5} weight={650} />,
          })}
        </p>

        {error && (
          <div
            className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg"
            role="alert"
          >
            {error}
          </div>
        )}

        <div className="mt-1.5 flex items-center justify-end gap-2.25">
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {tc("actions.cancel")}
          </button>
          <button
            type="submit"
            className="flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97] disabled:cursor-default disabled:opacity-65"
            disabled={pending || card.openAmount <= 0}
          >
            {pending && (
              <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            {t("submit")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
