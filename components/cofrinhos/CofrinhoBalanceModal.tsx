"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { HelpTip } from "@/components/ui/HelpTip";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { useToast } from "@/components/ui/ToastProvider";
import { adjustCofrinhoBalance, recordCofrinhoYield } from "@/lib/actions/cofrinhos";
import type { CofrinhoDTO } from "@/lib/cofrinho-types";
import { todayIso } from "@/lib/dates";
import { btn, btnAccent } from "@/lib/ui";

type BalanceAction = "yield" | "adjust";
const options = [
  { value: "yield", label: "Registrar rendimento" },
  { value: "adjust", label: "Ajustar saldo" },
] as const;
const cents = (value: number) => Math.round(value * 100) / 100;

interface CofrinhoBalanceModalProps {
  cofrinho: CofrinhoDTO;
  initialAction?: BalanceAction;
  onClose: () => void;
}

export function CofrinhoBalanceModal({ cofrinho, initialAction = "yield", onClose }: CofrinhoBalanceModalProps) {
  const router = useRouter();
  const toast = useToast();
  const inFlight = useRef(false);
  const [action, setAction] = useState<BalanceAction>(initialAction);
  const [amount, setAmount] = useState(initialAction === "adjust" ? String(cofrinho.balance) : "");
  const [gross, setGross] = useState<string | null>(null);
  const [date, setDate] = useState(todayIso());
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isAdjust = action === "adjust";
  const value = Number(amount);
  const valid = amount.trim() !== "" && Number.isFinite(value) && value >= 0;
  const nextBalance = valid ? (isAdjust ? value : cofrinho.balance + value) : cofrinho.balance;
  const difference = cents(nextBalance - cofrinho.balance);
  const grossOffset = cents(cofrinho.grossBalance - cofrinho.balance);
  const grossInput = gross ?? (valid ? String(cents(nextBalance + (nextBalance === 0 ? 0 : grossOffset))) : "");
  const grossValue = Number(grossInput);
  const nextGross =
    isAdjust && grossInput.trim() !== "" && Number.isFinite(grossValue) ? grossValue : cents(nextBalance + grossOffset);
  const grossChanged = isAdjust && gross !== null && cents(grossValue) !== cofrinho.grossBalance;

  const save = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      if (action === "yield") await recordCofrinhoYield(cofrinho.id, value, date);
      else await adjustCofrinhoBalance(cofrinho.id, value, date, cofrinho.balance, gross !== null ? grossValue : null);
      toast(
        action === "yield"
          ? "Rendimento registrado."
          : difference === 0
            ? "Saldo bruto atualizado."
            : "Saldo do cofrinho ajustado.",
      );
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar. Tente novamente.");
      setPending(false);
      inFlight.current = false;
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setError(null);
    if (!valid || (action === "yield" && value <= 0)) {
      setError(
        action === "yield" ? "Informe um rendimento maior que zero." : "Informe um saldo igual ou maior que zero.",
      );
      return;
    }
    if (isAdjust && gross !== null && (gross.trim() === "" || !Number.isFinite(grossValue) || grossValue < value)) {
      setError("O saldo bruto deve ser igual ou maior que o líquido.");
      return;
    }
    if (difference === 0 && !grossChanged) {
      setError("O saldo informado já é o saldo atual.");
      return;
    }
    if (isAdjust && difference !== 0) setConfirm(true);
    else void save();
  };

  const switchAction = (next: BalanceAction) => {
    setAction(next);
    setAmount(next === "adjust" ? String(cofrinho.balance) : "");
    setGross(null);
    setError(null);
  };

  if (confirm)
    return (
      <Modal
        key="balance-confirm"
        title="Confirmar ajuste de saldo?"
        onClose={() => setConfirm(false)}
        busy={pending}
        role="alertdialog"
        description={`O saldo de ${cofrinho.name} será atualizado para o valor informado.`}
      >
        <div className="space-y-3 rounded-xl border border-border bg-surface-2 p-3 text-sm">
          <div className="flex justify-between gap-3">
            <span className="text-muted">Saldo líquido atual</span>
            <Money value={cofrinho.balance} size={14} />
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-muted">Novo saldo líquido</span>
            <Money value={nextBalance} size={14} weight={700} />
          </div>
          {nextGross !== nextBalance && (
            <div className="flex justify-between gap-3">
              <span className="text-muted">Novo saldo bruto</span>
              <Money value={nextGross} size={14} />
            </div>
          )}
          <div className="flex justify-between gap-3 border-t border-border pt-3">
            <span className="text-muted">Ajuste no extrato</span>
            <Money value={difference} size={14} color={difference >= 0 ? "var(--pos)" : "var(--neg)"} />
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted">
          A diferença do saldo líquido ficará registrada como ajuste. O saldo das suas contas permanece igual.
        </p>
        {error && (
          <p className="mt-3 rounded-lg bg-neg-soft p-3 text-xs text-neg" role="alert">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={btn} data-autofocus disabled={pending} onClick={() => setConfirm(false)}>
            Voltar
          </button>
          <button
            type="button"
            className={`${btnAccent} disabled:opacity-60`}
            disabled={pending}
            onClick={() => void save()}
          >
            {pending ? "Ajustando…" : "Confirmar ajuste"}
          </button>
        </div>
      </Modal>
    );

  const dateField = (
    <div className="flex flex-col gap-2">
      <label htmlFor="cofrinho-balance-date" className="text-[13px] font-semibold text-muted">
        Data
      </label>
      <input
        id="cofrinho-balance-date"
        type="date"
        value={date}
        onChange={(event) => setDate(event.target.value)}
        required
        className="h-10 min-w-0 rounded-field border border-border bg-surface-2 px-3 text-sm text-text outline-none focus:border-accent"
      />
    </div>
  );

  return (
    <Modal
      key="balance-form"
      title={cofrinho.name}
      description="Atualize os valores da sua reserva."
      onClose={onClose}
      busy={pending}
    >
      <form onSubmit={submit} className="flex flex-col gap-3 [&_div.h-11\.5]:h-10">
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3 disabled:opacity-70">
          <Segmented value={action} options={options} onChange={switchAction} />
          <p className="text-xs leading-relaxed text-muted">
            {isAdjust
              ? "Informe os valores que aparecem hoje no seu banco. A diferença do líquido será registrada no extrato."
              : "Informe quanto rendeu em reais, já descontados impostos. Esse valor será somado ao cofrinho."}
          </p>
          {isAdjust ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <CurrencyInput
                  id="cofrinho-balance-amount"
                  label="Saldo líquido"
                  value={amount}
                  onValueChange={setAmount}
                  required
                  labelAside={
                    <HelpTip label="O que é saldo líquido?">
                      Quanto você recebe se resgatar hoje, já descontados impostos e taxas. É o valor usado nos totais
                      do app.
                    </HelpTip>
                  }
                />
                <CurrencyInput
                  id="cofrinho-balance-gross"
                  label="Saldo bruto"
                  value={grossInput}
                  onValueChange={(raw) => {
                    if (raw !== grossInput) setGross(raw);
                  }}
                  labelAside={
                    <HelpTip label="O que é saldo bruto?">
                      Valor antes de IR, IOF e taxas. Fica igual ou acima do líquido. Atualize quando seu banco mostrar
                      um bruto diferente.
                    </HelpTip>
                  }
                />
              </div>
              {dateField}
            </>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <CurrencyInput
                id="cofrinho-balance-amount"
                label="Rendimento líquido"
                value={amount}
                onValueChange={setAmount}
                required
              />
              {dateField}
            </div>
          )}
          <div className="space-y-2 rounded-xl bg-surface-2 p-3 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-muted">Saldo atual</span>
              <Money value={cofrinho.balance} size={13} />
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted">{isAdjust ? "Saldo após ajuste" : "Saldo após rendimento"}</span>
              <Money value={nextBalance} size={15} weight={700} />
            </div>
            {nextGross > nextBalance && (
              <div className="flex justify-between gap-2">
                <span className="text-muted">Bruto</span>
                <Money value={nextGross} size={13} color="var(--muted)" />
              </div>
            )}
            {valid && isAdjust && difference !== 0 && (
              <div className="flex justify-between gap-2 border-t border-border pt-2">
                <span className="text-muted">Diferença no líquido</span>
                <Money value={difference} size={13} color={difference >= 0 ? "var(--pos)" : "var(--neg)"} />
              </div>
            )}
          </div>
        </fieldset>
        {error && (
          <p className="rounded-lg bg-neg-soft p-3 text-xs text-neg" role="alert">
            {error}
          </p>
        )}
        <div className="mt-1 flex justify-end gap-2">
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            Cancelar
          </button>
          <button type="submit" className={`${btnAccent} disabled:opacity-60`} disabled={pending}>
            <Icon name={isAdjust ? "check" : "trend"} size={15} />
            {pending
              ? "Salvando…"
              : isAdjust
                ? difference === 0 && grossChanged
                  ? "Salvar bruto"
                  : "Revisar ajuste"
                : "Registrar rendimento"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
