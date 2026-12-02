"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { cancelSubscription } from "@/lib/actions/subscriptions";
import { todayIso } from "@/lib/dates";
import { fullDate } from "@/lib/subscription-schedule";
import type { SubscriptionDTO } from "@/lib/subscriptions";
import { btn, btnAccent, inputWrap } from "@/lib/ui";

interface CancelModalProps {
  subscription: SubscriptionDTO;
  onClose: () => void;
}

export function CancelModal({ subscription, onClose }: CancelModalProps) {
  const router = useRouter();
  const toast = useToast();
  const today = todayIso();
  const [keepAccess, setKeepAccess] = useState(subscription.nextChargeDate >= today);
  const [accessUntil, setAccessUntil] = useState(
    subscription.nextChargeDate >= today ? subscription.nextChargeDate : today,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    if (keepAccess && (!accessUntil || accessUntil < today)) {
      setError("Escolha uma data a partir de hoje.");
      return;
    }
    setError(null);
    setPending(true);
    try {
      await cancelSubscription(subscription.id, keepAccess ? accessUntil : null);
      toast(keepAccess ? `Cancelada. Acesso até ${fullDate(accessUntil)}.` : "Assinatura cancelada.");
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível cancelar. Tente novamente.");
      setPending(false);
    }
  };

  const option = (checked: boolean) =>
    `flex cursor-pointer items-start gap-3 rounded-field border px-3.5 py-3 transition-colors ${checked ? "border-accent bg-accent-soft" : "border-border bg-surface hover:bg-surface-hover"}`;

  return (
    <Modal
      title={`Cancelar ${subscription.name}`}
      description="Nenhuma cobrança nova será prevista. Você pode reativar depois."
      onClose={onClose}
      busy={pending}
    >
      <fieldset disabled={pending} className="flex flex-col gap-2.5">
        <legend className="mb-2 text-[13px] font-semibold text-muted">Você ainda tem acesso?</legend>
        <label className={option(keepAccess)}>
          <input
            type="radio"
            name="cancel-mode"
            checked={keepAccess}
            onChange={() => setKeepAccess(true)}
            className="mt-0.5 size-4 shrink-0 accent-accent"
          />
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-semibold text-text">Cancelei, mas continuo com acesso até uma data</span>
            <span className="mt-0.5 block text-xs text-muted">
              Fica marcada como cancelada com acesso e vai para as canceladas quando a data passar.
            </span>
            {keepAccess && (
              <span className={`${inputWrap} mt-2.5 max-w-52`}>
                <input
                  aria-label="Acesso até"
                  type="date"
                  min={today}
                  value={accessUntil}
                  onChange={(event) => setAccessUntil(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-sm font-medium text-text outline-none"
                />
              </span>
            )}
          </span>
        </label>
        <label className={option(!keepAccess)}>
          <input
            type="radio"
            name="cancel-mode"
            checked={!keepAccess}
            onChange={() => setKeepAccess(false)}
            className="mt-0.5 size-4 shrink-0 accent-accent"
          />
          <span className="min-w-0 text-sm">
            <span className="block font-semibold text-text">Cancelei e já não tenho acesso</span>
            <span className="mt-0.5 block text-xs text-muted">Vai direto para as canceladas.</span>
          </span>
        </label>
      </fieldset>

      {error && (
        <div className="mt-3 rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg" role="alert">
          {error}
        </div>
      )}

      <div className="mt-4 flex items-center justify-end gap-2.25 border-t border-border pt-4">
        <button type="button" className={btn} onClick={onClose} disabled={pending}>
          Voltar
        </button>
        <button type="button" className={`${btnAccent} disabled:opacity-65`} onClick={confirm} disabled={pending}>
          Confirmar cancelamento
        </button>
      </div>
    </Modal>
  );
}
