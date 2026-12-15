"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { contributeHolding, redeemHolding, updateHoldingValue } from "@/lib/actions/investments";
import type { HoldingDTO } from "@/lib/investments";
import type { AccountOption } from "@/lib/transactions";
import { btn } from "@/lib/ui";

type Action = "aportar" | "resgatar" | "atualizar";

interface HoldingActionsModalProps {
  holding: HoldingDTO;
  accounts: AccountOption[];
  onClose: () => void;
}

export function HoldingActionsModal({ holding, accounts, onClose }: HoldingActionsModalProps) {
  const router = useRouter();
  const t = useTranslations("investments.actionsModal");
  const tc = useTranslations("common");
  const [action, setAction] = useState<Action>("aportar");
  const [amount, setAmount] = useState("");
  const [newValue, setNewValue] = useState(String(holding.manualValue));
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      const account = accountId || null;
      const value = Number(amount.replace(",", "."));
      if (action === "aportar") await contributeHolding(holding.id, value, account);
      else if (action === "resgatar") await redeemHolding(holding.id, value, account);
      else await updateHoldingValue(holding.id, Number(newValue.replace(",", ".")));
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : tc("errors.generic"));
      setPending(false);
    }
  };

  const actionOptions = [
    { value: "aportar", label: t("actions.contribute") },
    { value: "resgatar", label: t("actions.redeem") },
    { value: "atualizar", label: t("actions.update") },
  ] as const;

  const accountOptions = accounts.map((a) => ({ value: a.id, label: a.name, sublabel: a.bank }));

  return (
    <Modal title={holding.name} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className="flex items-center justify-between rounded-field bg-surface-2 px-3.5 py-3">
          <span className="text-[13px] font-semibold text-muted">{t("currentValue")}</span>
          <Money value={holding.value} size={18} weight={700} />
        </div>

        <Segmented value={action} options={actionOptions} onChange={setAction} />

        {action === "atualizar" ? (
          <CurrencyInput
            id="holding-newvalue"
            label={t("fields.newValue")}
            value={newValue}
            onValueChange={setNewValue}
            min={0.01}
            required
          />
        ) : (
          <>
            <CurrencyInput
              id="holding-amount"
              label={action === "aportar" ? t("fields.contributeAmount") : t("fields.redeemAmount")}
              value={amount}
              onValueChange={setAmount}
              min={0.01}
              required
            />
            <FieldSelect
              id="holding-account"
              label={action === "aportar" ? t("fields.debitAccount") : t("fields.creditAccount")}
              value={accountId}
              options={accountOptions}
              onChange={setAccountId}
              emptyLabel={t("fields.noAccount")}
            />
          </>
        )}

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
            disabled={pending}
          >
            {pending && (
              <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            {action === "aportar"
              ? t("submit.contribute")
              : action === "resgatar"
                ? t("submit.redeem")
                : t("submit.update")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
