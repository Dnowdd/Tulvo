"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Modal } from "@/components/ui/Modal";
import { Segmented } from "@/components/ui/Segmented";
import { createTransaction, createTransfer, updateTransaction } from "@/lib/actions/transactions";
import { todayIso } from "@/lib/dates";
import type { AccountOption, CategoryOption } from "@/lib/transactions";
import { btn, field, fieldLabel, inputWrap, link } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

type Mode = "ENTRADA" | "SAIDA" | "TRANSFERENCIA";

const allModeOptions = [
  { value: "SAIDA", label: "Saída" },
  { value: "ENTRADA", label: "Entrada" },
  { value: "TRANSFERENCIA", label: "Transferência" },
] as const;

export interface EditableEntry {
  id: string;
  kind: "ENTRADA" | "SAIDA";
  description: string;
  amount: number;
  date: string;
  accountId: string;
  categoryId: string | null;
}

interface TransactionModalProps {
  accounts: AccountOption[];
  categories: CategoryOption[];
  editing?: EditableEntry;
  onClose: () => void;
}

export function TransactionModal({ accounts, categories, editing, onClose }: TransactionModalProps) {
  const router = useRouter();
  const modeOptions = editing ? allModeOptions.filter((o) => o.value !== "TRANSFERENCIA") : allModeOptions;
  const [mode, setMode] = useState<Mode>(editing?.kind ?? "SAIDA");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [date, setDate] = useState(editing?.date ?? todayIso());
  const [accountId, setAccountId] = useState(editing?.accountId ?? accounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(accounts[1]?.id ?? "");
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (accounts.length === 0) {
    return (
      <Modal title="Lançar manual" onClose={onClose}>
        <p className="text-sm leading-relaxed text-muted">
          Para lançar uma transação você precisa de pelo menos uma conta.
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
      const value = Number(amount.replace(",", "."));
      if (editing) {
        await updateTransaction(editing.id, { accountId, categoryId, description, amount: value, kind: mode as "ENTRADA" | "SAIDA", date });
      } else if (mode === "TRANSFERENCIA") {
        await createTransfer({ fromAccountId: accountId, toAccountId, amount: value, date });
      } else {
        await createTransaction({ accountId, categoryId, description, amount: value, kind: mode, date });
      }
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo deu errado. Tente novamente.");
      setPending(false);
    }
  };

  const accountSelect = (id: string, value: string, onChange: (v: string) => void, label: string) => (
    <div className={field}>
      <label className={fieldLabel} htmlFor={id}><span>{label}</span></label>
      <div className={inputWrap}>
        <select className={`${input} cursor-pointer appearance-none`} id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>{account.name}</option>
          ))}
        </select>
      </div>
    </div>
  );

  return (
    <Modal title={editing ? "Editar lançamento" : "Lançar manual"} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <Segmented value={mode} options={modeOptions} onChange={setMode} />

        {mode !== "TRANSFERENCIA" && (
          <div className={field}>
            <label className={fieldLabel} htmlFor="tx-desc"><span>Descrição</span></label>
            <div className={inputWrap}>
              <input
                className={input}
                id="tx-desc"
                placeholder={mode === "ENTRADA" ? "Salário, dividendos…" : "Mercado, aluguel…"}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                maxLength={80}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className={field}>
            <label className={fieldLabel} htmlFor="tx-amount"><span>Valor</span></label>
            <div className={inputWrap}>
              <span className="text-sm font-semibold text-faint">R$</span>
              <input
                className={`${input} tabular-nums`}
                id="tx-amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0,00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
          </div>
          <div className={field}>
            <label className={fieldLabel} htmlFor="tx-date"><span>Data</span></label>
            <div className={inputWrap}>
              <input className={input} id="tx-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
          </div>
        </div>

        {mode === "TRANSFERENCIA" ? (
          <div className="grid grid-cols-2 gap-3">
            {accountSelect("tx-from", accountId, setAccountId, "De")}
            {accountSelect("tx-to", toAccountId, setToAccountId, "Para")}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {accountSelect("tx-account", accountId, setAccountId, "Conta")}
            <div className={field}>
              <label className={fieldLabel} htmlFor="tx-category"><span>Categoria</span></label>
              <div className={inputWrap}>
                <select className={`${input} cursor-pointer appearance-none`} id="tx-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">Sem categoria</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>{category.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg" role="alert">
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
            disabled={pending}
          >
            {pending && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
            {editing ? "Salvar" : mode === "TRANSFERENCIA" ? "Transferir" : "Lançar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
