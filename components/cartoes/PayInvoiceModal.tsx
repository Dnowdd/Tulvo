"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { payInvoice } from "@/lib/actions/cards";
import { todayIso } from "@/lib/dates";
import type { CreditCardDTO } from "@/lib/cards";
import type { AccountOption } from "@/lib/transactions";
import { btn, field, fieldLabel, inputWrap, link } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

interface PayInvoiceModalProps {
  card: CreditCardDTO;
  accounts: AccountOption[];
  onClose: () => void;
}

export function PayInvoiceModal({ card, accounts, onClose }: PayInvoiceModalProps) {
  const router = useRouter();
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [date, setDate] = useState(todayIso());
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (accounts.length === 0) {
    return (
      <Modal title="Pagar fatura" onClose={onClose}>
        <p className="text-sm leading-relaxed text-muted">
          Para pagar a fatura você precisa de uma conta de onde o dinheiro vai sair.
        </p>
        <Link className={`${link} mt-3 self-start`} href="/contas">
          Criar minha primeira conta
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
      await payInvoice(card.id, accountId, date);
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo deu errado. Tente novamente.");
      setPending(false);
    }
  };

  const accountOptions = accounts.map((a) => ({ value: a.id, label: a.name, sublabel: a.bank }));

  return (
    <Modal title={`Pagar fatura · ${card.name}`} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className="flex items-center justify-between rounded-field bg-surface-2 px-3.5 py-3">
          <span className="text-[13px] font-semibold text-muted">Fatura aberta</span>
          <Money value={card.openAmount} size={18} weight={700} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <FieldSelect
            id="pay-account"
            label="Pagar com"
            value={accountId}
            options={accountOptions}
            onChange={setAccountId}
            required
          />
          <div className={field}>
            <label className={fieldLabel} htmlFor="pay-date">
              <span>Data</span>
            </label>
            <div className={inputWrap}>
              <input
                className={input}
                id="pay-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
          </div>
        </div>

        <p className="text-[12.5px] leading-relaxed text-faint">
          Os lançamentos abertos serão marcados como pagos e uma saída de{" "}
          <Money value={card.openAmount} size={12.5} weight={650} /> será registrada na conta escolhida.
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
            Cancelar
          </button>
          <button
            type="submit"
            className="flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97] disabled:cursor-default disabled:opacity-65"
            disabled={pending || card.openAmount <= 0}
          >
            {pending && (
              <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            Pagar fatura
          </button>
        </div>
      </form>
    </Modal>
  );
}
