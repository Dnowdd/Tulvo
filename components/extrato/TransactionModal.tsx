"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTheme } from "@/components/theme/ThemeProvider";
import { Modal } from "@/components/ui/Modal";
import { Icon } from "@/components/ui/Icon";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { createTransaction, createTransfer, updateTransaction } from "@/lib/actions/transactions";
import { todayIso } from "@/lib/dates";
import type { AccountOption, CategoryOption } from "@/lib/transactions";
import { btn, btnAccent, field, fieldLabel, inputWrap, link } from "@/lib/ui";

const input = "min-w-0 w-full flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

type Mode = "ENTRADA" | "SAIDA" | "TRANSFERENCIA";

const modeOptions = [
  { value: "SAIDA", label: "Despesa", icon: "arrow" },
  { value: "ENTRADA", label: "Receita", icon: "arrow-down" },
  { value: "TRANSFERENCIA", label: "Transferência", icon: "transfer" },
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
  duplicating?: EditableEntry;
  initialDate?: string;
  initialAccountId?: string;
  onClose: () => void;
  onSuccess?: (message: string) => void;
}

export function TransactionModal({ accounts, categories, editing, duplicating, initialDate, initialAccountId, onClose, onSuccess }: TransactionModalProps) {
  const router = useRouter();
  const { mode: themeMode } = useTheme();
  const initial = editing ?? duplicating;
  const [mode, setMode] = useState<Mode>(initial?.kind ?? "SAIDA");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [date, setDate] = useState(initial?.date ?? initialDate ?? todayIso());
  const [accountId, setAccountId] = useState(initial?.accountId ?? initialAccountId ?? accounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(accounts.find((a) => a.id !== (initialAccountId ?? accounts[0]?.id))?.id ?? "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submitLock = useRef(false);
  const title = editing ? "Editar lançamento" : duplicating ? "Duplicar lançamento" : "Novo lançamento";

  if (accounts.length === 0) {
    return (
      <Modal title={title} description="Registre e organize suas movimentações." onClose={onClose}>
        <div className="flex flex-col items-center gap-3 rounded-field bg-surface-2 p-6 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-text"><Icon name="wallet" size={22} /></span>
          <p className="text-sm leading-relaxed text-muted">Crie uma conta para registrar seu primeiro lançamento.</p>
          <Link className={link} href="/contas" prefetch={false}>Criar minha primeira conta <Icon name="arrow" size={14} /></Link>
        </div>
      </Modal>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitLock.current) return;
    setError(null);
    const value = Number(amount.replace(",", "."));
    if (!Number.isFinite(value) || value < 0.01 || value > 999_999_999) {
      setError("Informe um valor entre R$ 0,01 e R$ 999.999.999,00.");
      return;
    }
    if (mode !== "TRANSFERENCIA" && !description.trim()) {
      setError("Descreva o lançamento para encontrá-lo depois.");
      return;
    }
    if (mode === "TRANSFERENCIA" && accountId === toAccountId) {
      setError("Escolha contas diferentes para a transferência.");
      return;
    }
    if (!accounts.some((account) => account.id === accountId) || (mode === "TRANSFERENCIA" && !accounts.some((account) => account.id === toAccountId))) {
      setError("Selecione uma conta disponível para salvar o lançamento.");
      return;
    }
    if (mode !== "TRANSFERENCIA" && categoryId && !categories.some((category) => category.id === categoryId)) {
      setError("Selecione uma categoria disponível ou escolha Sem categoria.");
      return;
    }
    submitLock.current = true;
    setPending(true);
    try {
      if (editing) {
        await updateTransaction(editing.id, { accountId, categoryId, description: description.trim(), amount: value, kind: mode as "ENTRADA" | "SAIDA", date });
      } else if (mode === "TRANSFERENCIA") {
        await createTransfer({ fromAccountId: accountId, toAccountId, amount: value, date });
      } else {
        await createTransaction({ accountId, categoryId, description: description.trim(), amount: value, kind: mode, date });
      }
      onSuccess?.(editing ? "Lançamento atualizado." : duplicating ? "Lançamento duplicado." : mode === "TRANSFERENCIA" ? "Transferência registrada." : "Lançamento registrado.");
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar. Tente novamente.");
      submitLock.current = false;
      setPending(false);
    }
  };

  const accountOptions = accounts.map((a) => ({ value: a.id, label: a.name, sublabel: a.bank }));
  if (accountId && !accounts.some((a) => a.id === accountId)) accountOptions.unshift({ value: accountId, label: "Conta original indisponível", sublabel: "Selecione outra conta" });
  const categoryOptions = categories.map((c) => ({ value: c.id, label: c.name }));
  if (categoryId && !categories.some((c) => c.id === categoryId)) categoryOptions.unshift({ value: categoryId, label: "Categoria indisponível" });
  const availableModes = modeOptions.filter((option) => option.value !== "TRANSFERENCIA" || (!initial && accounts.length > 1));
  const submitLabel = editing ? "Salvar alterações" : duplicating ? "Salvar duplicação" : mode === "TRANSFERENCIA" ? "Confirmar transferência" : "Salvar lançamento";

  return (
    <Modal title={title} description={duplicating ? "Revise os dados da cópia antes de salvar um novo registro." : editing ? "Ajuste os dados e mantenha seu extrato organizado." : "Preencha os dados da movimentação nas suas contas."} onClose={onClose} busy={pending} wide>
      <form className="flex flex-col gap-5" onSubmit={handleSubmit} aria-busy={pending}>
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-5 disabled:opacity-70">
          <div className="grid grid-cols-2 gap-1.5 rounded-[14px] border border-border bg-surface-2 p-1.5 sm:flex" role="group" aria-label="Tipo de lançamento">
            {availableModes.map((option) => (
              <button key={option.value} type="button" aria-pressed={mode === option.value} className={`flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-field px-2.5 text-[13px] font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${option.value === "TRANSFERENCIA" ? "col-span-2" : ""} ${mode === option.value ? "bg-surface text-text shadow-card" : "text-muted hover:bg-surface-hover hover:text-text"}`} onClick={() => { setMode(option.value); setError(null); }}>
                <span className={mode === option.value ? option.value === "ENTRADA" ? "text-pos" : option.value === "SAIDA" ? "text-neg" : "text-accent" : "text-faint"}><Icon name={option.icon} size={16} /></span>
                {option.label}
              </button>
            ))}
          </div>

          {mode !== "TRANSFERENCIA" && (
            <div className={field}>
              <label className={fieldLabel} htmlFor="tx-desc">Descrição</label>
              <div className={inputWrap}>
                <input className={input} id="tx-desc" data-autofocus placeholder={mode === "ENTRADA" ? "Ex.: salário de outubro" : "Ex.: compras do mercado"} value={description} onChange={(e) => setDescription(e.target.value)} required maxLength={80} />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 min-[380px]:grid-cols-2">
            <CurrencyInput id="tx-amount" label="Valor" value={amount} onValueChange={setAmount} min={0.01} required />
            <div className={field}>
              <label className={fieldLabel} htmlFor="tx-date">Data do lançamento</label>
              <div className={inputWrap}><input className={input} style={{ colorScheme: themeMode }} id="tx-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
            </div>
          </div>

          {mode === "TRANSFERENCIA" ? (
            <>
              <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                <FieldSelect id="tx-from" label="Conta de origem" value={accountId} options={accountOptions} onChange={(value) => { setAccountId(value); if (value === toAccountId) setToAccountId(accounts.find((a) => a.id !== value)?.id ?? ""); }} required />
                <FieldSelect id="tx-to" label="Conta de destino" value={toAccountId} options={accountOptions.filter((a) => a.value !== accountId)} onChange={setToAccountId} required />
              </div>
              <div className="flex gap-2.5 rounded-field bg-accent-soft p-3.5 text-[12.5px] leading-relaxed text-accent-soft-text"><span className="mt-0.5 shrink-0"><Icon name="transfer" size={16} /></span>A transferência atualiza o saldo das duas contas e não representa uma receita ou despesa.</div>
            </>
          ) : (
            <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
              <FieldSelect id="tx-account" label="Conta" value={accountId} options={accountOptions} onChange={setAccountId} required />
              <FieldSelect id="tx-category" label="Categoria" value={categoryId} options={categoryOptions} onChange={setCategoryId} emptyLabel="Sem categoria" />
            </div>
          )}
        </fieldset>

        {error && <div className="rounded-field bg-neg-soft px-3.5 py-3 text-[13px] leading-relaxed font-medium text-neg" role="alert">{error}</div>}

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border pt-4">
          <button type="button" className={`${btn} disabled:cursor-wait disabled:opacity-60`} onClick={onClose} disabled={pending}>Cancelar</button>
          <button type="submit" className={`${btnAccent} justify-center disabled:cursor-wait disabled:opacity-65`} disabled={pending}>
            {pending ? <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <Icon name="check" size={15} />}
            {pending ? "Salvando…" : submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
