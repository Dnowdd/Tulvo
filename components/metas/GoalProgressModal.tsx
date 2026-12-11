"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { Segmented } from "@/components/ui/Segmented";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { depositGoal, withdrawGoal } from "@/lib/actions/goals";
import type { GoalDTO } from "@/lib/goals";
import { btn } from "@/lib/ui";

type Action = "guardar" | "resgatar";

interface GoalProgressModalProps {
  goal: GoalDTO;
  onClose: () => void;
}

export function GoalProgressModal({ goal, onClose }: GoalProgressModalProps) {
  const router = useRouter();
  const t = useTranslations("goals.progressModal");
  const tc = useTranslations("common");
  const [action, setAction] = useState<Action>("guardar");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      const value = Number(amount.replace(",", "."));
      if (action === "guardar") await depositGoal(goal.id, value);
      else await withdrawGoal(goal.id, value);
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : tc("errors.generic"));
      setPending(false);
    }
  };

  const actionOptions = [
    { value: "guardar", label: t("actions.deposit") },
    { value: "resgatar", label: t("actions.withdraw") },
  ] as const;

  return (
    <Modal title={goal.name} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className="flex items-center justify-between rounded-field bg-surface-2 px-3.5 py-3">
          <span className="text-[13px] font-semibold text-muted">{t("saved")}</span>
          <Money value={goal.current} size={18} weight={700} />
        </div>

        <Segmented value={action} options={actionOptions} onChange={setAction} />

        <CurrencyInput
          id="goal-amount"
          label={action === "guardar" ? t("fields.depositAmount") : t("fields.withdrawAmount")}
          value={amount}
          onValueChange={setAmount}
          min={0.01}
          required
        />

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
            {action === "guardar" ? t("actions.deposit") : t("actions.withdraw")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
