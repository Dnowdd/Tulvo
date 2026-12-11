"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { archiveBankAccount, createBankAccount, updateBankAccount } from "@/lib/actions/bank-accounts";
import { ACCOUNT_HUES, type BankAccountDTO } from "@/lib/account-types";
import { hueColor } from "@/lib/colors";
import { BankAccountType } from "@/lib/generated/prisma/enums";
import { btn, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

interface AccountModalProps {
  account: BankAccountDTO | null;
  onClose: () => void;
}

export function AccountModal({ account, onClose }: AccountModalProps) {
  const router = useRouter();
  const t = useTranslations("accounts.modal");
  const tt = useTranslations("accounts.types");
  const tc = useTranslations("common");
  const [name, setName] = useState(account?.name ?? "");
  const [bank, setBank] = useState(account?.bank ?? "");
  const [type, setType] = useState<BankAccountType>(account?.type ?? "CORRENTE");
  const [last4, setLast4] = useState(account?.last4 ?? "");
  const [balance, setBalance] = useState(account ? String(account.balance) : "");
  const [hue, setHue] = useState(account?.hue ?? ACCOUNT_HUES[0]);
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
    const data = { name, bank, type, last4, hue, balance: Number(balance.replace(",", ".")) || 0 };
    run(() => (account ? updateBankAccount(account.id, data) : createBankAccount(data)));
  };

  const handleArchive = () => {
    if (!account || pending) return;
    if (!window.confirm(t("archiveConfirm", { name: account.name }))) return;
    run(() => archiveBankAccount(account.id));
  };

  const accountTypeOptions = Object.values(BankAccountType).map((value) => ({
    value,
    label: tt(value),
  }));

  return (
    <Modal title={account ? t("titleEdit") : t("titleNew")} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className={field}>
          <label className={fieldLabel} htmlFor="account-name">
            <span>{t("name")}</span>
          </label>
          <div className={inputWrap}>
            <input
              className={input}
              id="account-name"
              placeholder={t("namePlaceholder")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={40}
            />
          </div>
        </div>

        <div className={field}>
          <label className={fieldLabel} htmlFor="account-bank">
            <span>{t("bank")}</span>
          </label>
          <div className={inputWrap}>
            <input
              className={input}
              id="account-bank"
              placeholder={t("bankPlaceholder")}
              value={bank}
              onChange={(e) => setBank(e.target.value)}
              required
              maxLength={40}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <FieldSelect
            id="account-type"
            label={t("type")}
            value={type}
            options={accountTypeOptions}
            onChange={(v) => setType(v as BankAccountType)}
            required
          />
          <div className={field}>
            <label className={fieldLabel} htmlFor="account-last4">
              <span>{t("last4")}</span>
            </label>
            <div className={inputWrap}>
              <input
                className={input}
                id="account-last4"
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

        <CurrencyInput id="account-balance" label={t("balance")} value={balance} onValueChange={setBalance} />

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
          {account && (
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
            {account ? tc("actions.save") : tc("actions.add")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
