"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { archiveBankAccount, createBankAccount, updateBankAccount } from "@/lib/actions/bank-accounts";
import { ACCOUNT_HUES, ACCOUNT_TYPE_LABELS, type BankAccountDTO } from "@/lib/account-types";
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
      setError(e instanceof Error ? e.message : "Algo deu errado. Tente novamente.");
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
    if (!window.confirm(`Arquivar a conta "${account.name}"? Ela some das listas, mas nada é apagado.`)) return;
    run(() => archiveBankAccount(account.id));
  };

  return (
    <Modal title={account ? "Editar conta" : "Adicionar conta"} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className={field}>
          <label className={fieldLabel} htmlFor="account-name"><span>Nome da conta</span></label>
          <div className={inputWrap}>
            <input className={input} id="account-name" placeholder="Conta Corrente" value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />
          </div>
        </div>

        <div className={field}>
          <label className={fieldLabel} htmlFor="account-bank"><span>Instituição</span></label>
          <div className={inputWrap}>
            <input className={input} id="account-bank" placeholder="Banco Premium" value={bank} onChange={(e) => setBank(e.target.value)} required maxLength={40} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className={field}>
            <label className={fieldLabel} htmlFor="account-type"><span>Tipo</span></label>
            <div className={inputWrap}>
              <select
                className={`${input} cursor-pointer appearance-none`}
                id="account-type"
                value={type}
                onChange={(e) => setType(e.target.value as BankAccountType)}
              >
                {Object.values(BankAccountType).map((value) => (
                  <option key={value} value={value}>{ACCOUNT_TYPE_LABELS[value]}</option>
                ))}
              </select>
            </div>
          </div>
          <div className={field}>
            <label className={fieldLabel} htmlFor="account-last4"><span>Últimos 4 dígitos</span></label>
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

        <div className={field}>
          <label className={fieldLabel} htmlFor="account-balance"><span>Saldo atual</span></label>
          <div className={inputWrap}>
            <span className="text-sm font-semibold text-faint">R$</span>
            <input
              className={`${input} tabular-nums`}
              id="account-balance"
              type="number"
              step="0.01"
              placeholder="0,00"
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
            />
          </div>
        </div>

        <div className={field}>
          <span className={fieldLabel}><span>Cor</span></span>
          <div className="flex gap-2.5">
            {ACCOUNT_HUES.map((option) => (
              <button
                key={option}
                type="button"
                className={`size-7.5 cursor-pointer rounded-full transition hover:scale-110 ${hue === option ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : ""}`}
                style={{ background: hueColor(option) }}
                onClick={() => setHue(option)}
                title={`Cor ${option}`}
              />
            ))}
          </div>
        </div>

        {error && (
          <div className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg" role="alert">
            {error}
          </div>
        )}

        <div className="mt-1.5 flex items-center gap-2.25">
          {account && (
            <button type="button" className={`${btn} text-neg`} onClick={handleArchive} disabled={pending}>
              Arquivar
            </button>
          )}
          <div className="flex-1" />
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            Cancelar
          </button>
          <button
            type="submit"
            className="flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97] disabled:cursor-default disabled:opacity-65"
            disabled={pending}
          >
            {pending && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
            {account ? "Salvar" : "Adicionar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
