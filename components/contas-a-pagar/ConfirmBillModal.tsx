"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { DatePicker } from "@/components/ui/DatePicker";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import type { Locale } from "@/i18n/config";
import { confirmBill, skipBill } from "@/lib/actions/recurring";
import type { BillOccurrenceDTO } from "@/lib/bills";
import { todayIso } from "@/lib/dates";
import { fullDate } from "@/lib/subscription-schedule";
import { btn, btnAccent, field, fieldLabel } from "@/lib/ui";

interface ConfirmBillModalProps {
  bill: BillOccurrenceDTO;
  onClose: () => void;
}

export function ConfirmBillModal({ bill, onClose }: ConfirmBillModalProps) {
  const router = useRouter();
  const toast = useToast();
  const locale = useLocale() as Locale;
  const t = useTranslations("bills.confirm");
  const tf = useTranslations("bills.form");
  const tc = useTranslations("common");
  const today = todayIso();
  const transfer = bill.kind === "MOVIMENTACAO";
  const [amount, setAmount] = useState(bill.amount.toFixed(2));
  const [date, setDate] = useState(bill.date <= today ? bill.date : today);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const run = async (action: () => Promise<void>, message: string) => {
    setError(null);
    setPending(true);
    try {
      await action();
      toast(message);
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tf("saveFailed"));
      setPending(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    void run(
      () => confirmBill(bill.entryId, bill.date, { amount: Number(amount.replace(",", ".")) || 0, date }),
      transfer
        ? t("transferred", { account: bill.accountName, destination: bill.toAccountName ?? "" })
        : t("confirmed", { account: bill.accountName }),
    );
  };

  return (
    <Modal
      title={t("title", { name: bill.description })}
      description={
        transfer
          ? t("transferDescription", {
              date: fullDate(bill.date, locale),
              account: bill.accountName,
              destination: bill.toAccountName ?? "",
            })
          : t("description", { date: fullDate(bill.date, locale), account: bill.accountName })
      }
      onClose={onClose}
      busy={pending}
    >
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} aria-busy={pending}>
        <fieldset
          disabled={pending}
          className="grid min-w-0 grid-cols-1 items-start gap-3 disabled:opacity-70 sm:grid-cols-2"
        >
          <CurrencyInput
            id="bill-confirm-amount"
            label={t("amount")}
            value={amount}
            onValueChange={setAmount}
            min={0.01}
            required
          />
          <div className={field}>
            <label className={fieldLabel} htmlFor="bill-confirm-date">
              {transfer ? t("transferredOn") : bill.kind === "ENTRADA" ? t("receivedOn") : t("paidOn")}
            </label>
            <DatePicker id="bill-confirm-date" value={date} onChange={setDate} required />
          </div>
        </fieldset>

        {error && (
          <div className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg" role="alert">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.25 border-t border-border pt-4">
          <button
            type="button"
            className={btn}
            disabled={pending}
            onClick={() => run(() => skipBill(bill.entryId, bill.date), t("skipped"))}
          >
            {t("skip")}
          </button>
          <div className="flex-1" />
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {tc("actions.cancel")}
          </button>
          <button type="submit" className={`${btnAccent} disabled:opacity-65`} disabled={pending}>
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
