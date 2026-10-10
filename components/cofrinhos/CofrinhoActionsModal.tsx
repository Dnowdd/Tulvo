"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { useToast } from "@/components/ui/ToastProvider";
import { guardarCofrinho, resgatarCofrinho } from "@/lib/actions/cofrinhos";
import type { CofrinhoDTO } from "@/lib/cofrinho-types";
import type { AccountOption } from "@/lib/transactions";
import { todayIso } from "@/lib/dates";
import { btn, btnAccent } from "@/lib/ui";

type Action = "guardar" | "resgatar";
const actionOptions = [
  { value: "guardar", label: "Guardar" },
  { value: "resgatar", label: "Resgatar" },
] as const;

interface CofrinhoActionsModalProps {
  cofrinho: CofrinhoDTO;
  accounts: AccountOption[];
  initialAction?: Action;
  onClose: () => void;
}

export function CofrinhoActionsModal({
  cofrinho,
  accounts,
  initialAction = "guardar",
  onClose,
}: CofrinhoActionsModalProps) {
  const router = useRouter();
  const toast = useToast();
  const inFlight = useRef(false);
  const [action, setAction] = useState<Action>(initialAction);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIso());
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const value = Number(amount);
  const nextBalance =
    amount && Number.isFinite(value) ? cofrinho.balance + (action === "guardar" ? value : -value) : cofrinho.balance;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    setError(null);
    if (!Number.isFinite(value) || value <= 0) {
      setError("Informe um valor maior que zero.");
      return;
    }
    if (action === "resgatar" && value > cofrinho.balance) {
      setError("O valor do resgate supera o saldo disponível.");
      return;
    }
    if (!accountId) {
      setError("Selecione uma conta para a transferência.");
      return;
    }
    inFlight.current = true;
    setPending(true);
    try {
      if (action === "guardar") await guardarCofrinho(cofrinho.id, value, accountId, date);
      else await resgatarCofrinho(cofrinho.id, value, accountId, date);
      toast(action === "guardar" ? "Valor guardado no cofrinho." : "Resgate registrado.");
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Algo deu errado. Tente novamente.");
      setPending(false);
      inFlight.current = false;
    }
  };

  return (
    <Modal title={cofrinho.name} onClose={onClose} busy={pending}>
      {accounts.length === 0 ? (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-muted">
            Cadastre uma conta para transferir dinheiro para o cofrinho ou receber um resgate.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className={btn} onClick={onClose}>
              Fechar
            </button>
            <Link className={btnAccent} href="/contas" onClick={onClose}>
              Adicionar conta
            </Link>
          </div>
        </div>
      ) : (
        <form className="flex flex-col gap-3 [&_div.h-11\.5]:h-10" onSubmit={handleSubmit}>
          <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3 disabled:opacity-70">
            <div className="flex items-center justify-between rounded-xl bg-surface-2 p-3">
              <span className="text-xs text-muted">Saldo disponível</span>
              <Money value={cofrinho.balance} size={17} weight={700} />
            </div>
            <Segmented
              value={action}
              options={actionOptions}
              onChange={(next) => {
                setAction(next);
                setError(null);
              }}
            />
            {action === "resgatar" && cofrinho.balance <= 0 && (
              <p className="rounded-lg bg-surface-2 p-3 text-xs text-muted">
                Este cofrinho ainda não tem saldo para resgate. Você pode guardar dinheiro primeiro.
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <CurrencyInput
                id="cofrinho-amount"
                label={action === "guardar" ? "Quanto guardar" : "Quanto resgatar"}
                value={amount}
                onValueChange={setAmount}
                min={0.01}
                required
              />
              <div className="flex flex-col gap-2">
                <label className="text-[13px] font-semibold text-muted" htmlFor="cofrinho-date">
                  Data
                </label>
                <input
                  className="h-10 min-w-0 rounded-field border border-border bg-surface-2 px-3 text-sm text-text outline-none focus:border-accent"
                  id="cofrinho-date"
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                  required
                />
              </div>
            </div>
            <SearchableSelect
              id="cofrinho-account"
              label={action === "guardar" ? "Debitar da conta" : "Creditar na conta"}
              value={accountId}
              options={accounts.map((account) => ({ value: account.id, label: account.name, sublabel: account.bank }))}
              onChange={setAccountId}
              required
              disabled={pending}
            />
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted">Saldo após {action === "guardar" ? "depósito" : "resgate"}</span>
              <Money value={nextBalance} size={14} color={nextBalance < 0 ? "var(--neg)" : "var(--text)"} />
            </div>
          </fieldset>
          {error && (
            <div className="rounded-lg bg-neg-soft p-3 text-xs text-neg" role="alert">
              {error}
            </div>
          )}
          <div className="mt-1 flex justify-end gap-2">
            <button type="button" className={btn} onClick={onClose} disabled={pending}>
              Cancelar
            </button>
            <button type="submit" className={`${btnAccent} disabled:opacity-60`} disabled={pending}>
              {pending ? "Salvando…" : action === "guardar" ? "Guardar" : "Resgatar"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
