"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { DatePicker } from "@/components/ui/DatePicker";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { Money } from "@/components/ui/Money";
import { useToast } from "@/components/ui/ToastProvider";
import { deleteCofrinhoMovement, updateCofrinhoMovement } from "@/lib/actions/cofrinhos";
import type { Locale } from "@/i18n/config";
import { cofrinhoMovementDelta, type CofrinhoMovementDTO } from "@/lib/cofrinho-types";
import { dayLabel } from "@/lib/dates";
import { btn, btnAccent } from "@/lib/ui";

interface CofrinhoMovementEditModalProps {
  movement: CofrinhoMovementDTO;
  cofrinhoName: string;
  onClose: () => void;
}

export function CofrinhoMovementEditModal({ movement, cofrinhoName, onClose }: CofrinhoMovementEditModalProps) {
  const router = useRouter();
  const t = useTranslations("cofrinhos.movementModal");
  const tKinds = useTranslations("cofrinhos.movementKinds");
  const tc = useTranslations("common");
  const locale = useLocale() as Locale;
  const toast = useToast();
  const inFlight = useRef(false);
  const [amount, setAmount] = useState(String(movement.amount));
  const [date, setDate] = useState(movement.date);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isAdjustment = movement.kind === "AJUSTE";

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current || isAdjustment) return;
    setError(null);
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError(t("errors.amountPositive"));
      return;
    }
    inFlight.current = true;
    setPending(true);
    try {
      await updateCofrinhoMovement(movement.id, value, date);
      toast(t("toast.updated"));
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tc("errors.generic"));
      setPending(false);
      inFlight.current = false;
    }
  };

  if (confirmDelete)
    return (
      <ConfirmDialog
        title={t("delete.title")}
        description={
          <>
            {t.rich("delete.description", {
              kind: tKinds(movement.kind),
              name: cofrinhoName,
              amount: () => <Money value={Math.abs(movement.amount)} size={14} />,
            })}
            {movement.accountName && <> {t("delete.transfer", { account: movement.accountName })}</>}
          </>
        }
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deleteCofrinhoMovement(movement.id);
          toast(t("toast.deleted"));
          router.refresh();
          onClose();
        }}
      />
    );

  return (
    <Modal
      title={isAdjustment ? t("adjustmentTitle") : t("editTitle")}
      description={`${tKinds(movement.kind)} · ${cofrinhoName}`}
      onClose={onClose}
      busy={pending}
    >
      <form className="flex flex-col gap-3 [&_div.h-11\.5]:h-10" onSubmit={handleSubmit}>
        {isAdjustment ? (
          <>
            <div className="space-y-3 rounded-xl bg-surface-2 p-3 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-muted">{t("adjustment.date")}</span>
                <span className="text-text">
                  {dayLabel(new Date(`${movement.date}T00:00:00.000Z`), locale)} {movement.date.slice(0, 4)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">{t("adjustment.difference")}</span>
                <Money
                  value={cofrinhoMovementDelta(movement.kind, movement.amount)}
                  size={15}
                  color={movement.amount >= 0 ? "var(--pos)" : "var(--neg)"}
                />
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">{t("adjustment.balanceAfter")}</span>
                <Money value={movement.balanceAfter} size={15} />
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted">{t("adjustment.hint")}</p>
          </>
        ) : (
          <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3 disabled:opacity-70">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <CurrencyInput
                id="mov-amount"
                label={t("fields.amount")}
                value={amount}
                onValueChange={setAmount}
                min={0.01}
                required
              />
              <div className="flex flex-col gap-2">
                <label className="text-[13px] font-semibold text-muted" htmlFor="mov-date">
                  {t("fields.date")}
                </label>
                <DatePicker id="mov-date" value={date} onChange={setDate} required variant="compact" />
              </div>
            </div>
            {movement.accountName ? (
              <p className="text-xs text-muted">
                {movement.kind === "GUARDAR" ? t("debitedFrom") : t("creditedTo")}:{" "}
                <span className="font-medium text-text">{movement.accountName}</span>
              </p>
            ) : (
              <p className="text-xs text-faint">{t("yieldOnly")}</p>
            )}
          </fieldset>
        )}
        {error && (
          <div className="rounded-lg bg-neg-soft p-3 text-xs text-neg" role="alert">
            {error}
          </div>
        )}
        <div className="mt-1 flex items-center gap-2">
          <button
            type="button"
            className="mr-auto cursor-pointer text-xs font-medium text-neg hover:underline disabled:opacity-50"
            onClick={() => setConfirmDelete(true)}
            disabled={pending}
          >
            {tc("actions.delete")}
          </button>
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {isAdjustment ? tc("actions.close") : tc("actions.cancel")}
          </button>
          {!isAdjustment && (
            <button type="submit" className={`${btnAccent} disabled:opacity-60`} disabled={pending}>
              {pending ? tc("actions.saving") : tc("actions.save")}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
