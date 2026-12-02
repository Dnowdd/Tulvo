"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { Modal } from "@/components/ui/Modal";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { Segmented } from "@/components/ui/Segmented";
import { useToast } from "@/components/ui/ToastProvider";
import {
  createSubscription,
  reactivateSubscription,
  updateSubscription,
  type SubscriptionInput,
} from "@/lib/actions/subscriptions";
import { todayIso } from "@/lib/dates";
import { fmt } from "@/lib/format";
import type { CardOption } from "@/lib/statement-options";
import { fullDate, intervalLabel, type IntervalUnit, type IntroKind } from "@/lib/subscription-schedule";
import type { SubscriptionDTO } from "@/lib/subscriptions";
import { btn, btnAccent, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 w-full flex-1 bg-transparent text-sm font-medium text-text outline-none placeholder:text-faint";

const unitOptions = [
  { value: "MONTH", label: "Mês" },
  { value: "YEAR", label: "Ano" },
  { value: "WEEK", label: "Semana" },
] as const;

const introOptions = [
  { value: "NONE", label: "Nenhuma" },
  { value: "FREE", label: "Grátis" },
  { value: "PREPAID", label: "Pago adiantado" },
  { value: "DISCOUNT", label: "Promoção" },
] as const;

const paymentOptions = [
  { value: "none", label: "Não definido" },
  { value: "card", label: "Cartão" },
  { value: "account", label: "Conta" },
] as const;

export interface SubscriptionCategory {
  id: string;
  name: string;
  hue: number;
}

export interface SubscriptionAccount {
  id: string;
  name: string;
  bank: string;
}

interface SubscriptionModalProps {
  mode: "new" | "edit" | "reactivate";
  subscription: SubscriptionDTO | null;
  categories: SubscriptionCategory[];
  accounts: SubscriptionAccount[];
  cards: CardOption[];
  onClose: () => void;
}

function addMonthIso(iso: string) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 10);
}

export function SubscriptionModal({
  mode,
  subscription,
  categories,
  accounts,
  cards,
  onClose,
}: SubscriptionModalProps) {
  const router = useRouter();
  const toast = useToast();
  const today = todayIso();
  const s = subscription;
  const [name, setName] = useState(s?.name ?? "");
  const [plan, setPlan] = useState(s?.plan ?? "");
  const [amount, setAmount] = useState(s ? s.amount.toFixed(2) : "");
  const [unit, setUnit] = useState<IntervalUnit>(s?.intervalUnit ?? "MONTH");
  const [count, setCount] = useState(String(s?.intervalCount ?? 1));
  const keepIntro = mode !== "reactivate" && s?.introKind && s.introEndsAt && s.introEndsAt >= today;
  const [intro, setIntro] = useState<IntroKind | "NONE">(keepIntro ? s!.introKind! : "NONE");
  const [introAmount, setIntroAmount] = useState(keepIntro && s?.introAmount != null ? s.introAmount.toFixed(2) : "");
  const [introEndsAt, setIntroEndsAt] = useState(keepIntro ? s!.introEndsAt! : addMonthIso(today));
  const [nextChargeDate, setNextChargeDate] = useState(
    s && (mode !== "reactivate" || s.nextChargeDate >= today) ? s.nextChargeDate : today,
  );
  const [categoryId, setCategoryId] = useState(s?.categoryId ?? "");
  const [payment, setPayment] = useState<SubscriptionInput["payment"]>(
    s?.cardId && cards.length ? "card" : s?.accountId && accounts.length ? "account" : cards.length ? "card" : "none",
  );
  const [cardId, setCardId] = useState(s?.cardId ?? cards[0]?.id ?? "");
  const [accountId, setAccountId] = useState(s?.accountId ?? accounts[0]?.id ?? "");
  const [cancelReminder, setCancelReminder] = useState(mode === "reactivate" ? false : (s?.cancelReminder ?? false));
  const [notes, setNotes] = useState(s?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const value = Number(amount.replace(",", ".")) || 0;
  const countValue = Math.max(1, Math.min(36, Math.round(Number(count) || 1)));
  const startsLater = intro === "FREE" || intro === "PREPAID";
  const firstCharge = startsLater ? introEndsAt : nextChargeDate;

  const title = mode === "new" ? "Nova assinatura" : mode === "edit" ? "Editar assinatura" : "Reativar assinatura";
  const description =
    mode === "reactivate"
      ? "Mantenha o plano anterior ou ajuste valor, frequência e data antes de reativar."
      : "Acompanhe quanto custa e quando vai ser cobrada.";

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setError(null);
    if (!firstCharge) {
      setError("Informe a data da próxima cobrança.");
      return;
    }
    const data: SubscriptionInput = {
      name,
      plan,
      categoryId,
      amount: value,
      intervalUnit: unit,
      intervalCount: countValue,
      nextChargeDate: firstCharge,
      introKind: intro === "NONE" ? null : intro,
      introAmount: intro === "DISCOUNT" ? Number(introAmount.replace(",", ".")) : null,
      introEndsAt: intro === "NONE" ? null : introEndsAt,
      payment,
      cardId,
      accountId,
      cancelReminder,
      notes,
    };
    setPending(true);
    try {
      if (mode === "new") await createSubscription(data);
      else if (mode === "edit") await updateSubscription(s!.id, data);
      else await reactivateSubscription(s!.id, data);
      toast(
        mode === "new"
          ? "Assinatura adicionada."
          : mode === "edit"
            ? "Assinatura atualizada."
            : "Assinatura reativada.",
      );
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar. Tente novamente.");
      setPending(false);
    }
  };

  return (
    <Modal title={title} description={description} onClose={onClose} busy={pending} wide>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} aria-busy={pending}>
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4 disabled:opacity-70">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={field}>
              <label className={fieldLabel} htmlFor="sub-name">
                Nome
              </label>
              <div className={inputWrap}>
                <input
                  id="sub-name"
                  className={input}
                  placeholder="Ex.: Netflix, domínio do site"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={60}
                  required
                />
              </div>
            </div>
            <div className={field}>
              <label className={fieldLabel} htmlFor="sub-plan">
                Plano (opcional)
              </label>
              <div className={inputWrap}>
                <input
                  id="sub-plan"
                  className={input}
                  placeholder="Ex.: Premium família"
                  value={plan}
                  onChange={(event) => setPlan(event.target.value)}
                  maxLength={60}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
            <CurrencyInput
              id="sub-amount"
              label="Valor normal da cobrança"
              value={amount}
              onValueChange={setAmount}
              min={0.01}
              required
            />
            <div className={field}>
              <span className={fieldLabel}>Cobrada a cada</span>
              <div className="flex items-center gap-2">
                <div className={`${inputWrap} w-18 flex-none`}>
                  <input
                    aria-label="Quantidade"
                    className={`${input} text-center`}
                    type="number"
                    min={1}
                    max={36}
                    value={count}
                    onChange={(event) => setCount(event.target.value)}
                  />
                </div>
                <Segmented value={unit} options={unitOptions} onChange={setUnit} />
              </div>
              <span className="text-xs text-faint">
                {value > 0 ? `${fmt(value)} ${intervalLabel(unit, countValue)}` : intervalLabel(unit, countValue)}
              </span>
            </div>
          </div>

          <div className={field}>
            <span className={fieldLabel}>Condição especial</span>
            <div className="flex flex-wrap">
              <Segmented value={intro} options={introOptions} onChange={setIntro} />
            </div>
          </div>

          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
            {intro === "DISCOUNT" && (
              <CurrencyInput
                id="sub-intro-amount"
                label="Valor promocional"
                value={introAmount}
                onValueChange={setIntroAmount}
                min={0}
                required
              />
            )}
            {intro !== "NONE" && (
              <div className={field}>
                <label className={fieldLabel} htmlFor="sub-intro-end">
                  {intro === "FREE" ? "Grátis até" : intro === "PREPAID" ? "Pago até" : "Promoção até"}
                </label>
                <div className={inputWrap}>
                  <input
                    id="sub-intro-end"
                    className={input}
                    type="date"
                    value={introEndsAt}
                    onChange={(event) => setIntroEndsAt(event.target.value)}
                    required
                  />
                </div>
              </div>
            )}
            {!startsLater && (
              <div className={field}>
                <label className={fieldLabel} htmlFor="sub-next">
                  Próxima cobrança
                </label>
                <div className={inputWrap}>
                  <input
                    id="sub-next"
                    className={input}
                    type="date"
                    value={nextChargeDate}
                    onChange={(event) => setNextChargeDate(event.target.value)}
                    required
                  />
                </div>
              </div>
            )}
          </div>
          {intro !== "NONE" && introEndsAt && (
            <p className="rounded-lg bg-accent-soft px-3 py-2.5 text-xs leading-relaxed text-accent-soft-text">
              {intro === "FREE"
                ? `Sem cobrança até ${fullDate(introEndsAt)}. A primeira cobrança de ${fmt(value)} será nesse dia.`
                : intro === "PREPAID"
                  ? `Já está pago até ${fullDate(introEndsAt)}. A renovação de ${fmt(value)} será nesse dia.`
                  : `As cobranças até ${fullDate(introEndsAt)} saem pelo valor promocional. Depois voltam a ${fmt(value)}.`}
            </p>
          )}

          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
            <SearchableSelect
              id="sub-category"
              label="Categoria"
              value={categoryId}
              options={categories.map((category) => ({
                value: category.id,
                label: category.name,
                hue: category.hue,
              }))}
              onChange={setCategoryId}
              emptyLabel="Sem categoria"
            />
            <div className={field}>
              <span className={fieldLabel}>Pago com</span>
              <Segmented
                value={payment}
                options={paymentOptions.filter(
                  (option) =>
                    (option.value !== "card" || cards.length > 0) &&
                    (option.value !== "account" || accounts.length > 0),
                )}
                onChange={setPayment}
              />
            </div>
          </div>
          {payment === "card" && cards.length > 0 && (
            <SearchableSelect
              id="sub-card"
              label="Cartão"
              value={cardId}
              options={cards.map((card) => ({
                value: card.id,
                label: card.name,
                sublabel: [card.brand, card.last4 ? `•••• ${card.last4}` : ""].filter(Boolean).join(" · "),
              }))}
              onChange={setCardId}
              required
            />
          )}
          {payment === "account" && accounts.length > 0 && (
            <SearchableSelect
              id="sub-account"
              label="Conta"
              value={accountId}
              options={accounts.map((account) => ({ value: account.id, label: account.name, sublabel: account.bank }))}
              onChange={setAccountId}
              required
            />
          )}

          <label className="flex cursor-pointer items-start gap-3 rounded-field border border-border bg-surface-2 px-3.5 py-3">
            <input
              type="checkbox"
              checked={cancelReminder}
              onChange={(event) => setCancelReminder(event.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-accent"
            />
            <span className="min-w-0 text-sm">
              <span className="block font-semibold text-text">Quero cancelar antes da próxima cobrança</span>
              <span className="mt-0.5 block text-xs text-muted">
                Ela aparece em “Para cancelar” e você recebe um aviso perto da data.
              </span>
            </span>
          </label>

          <div className={field}>
            <label className={fieldLabel} htmlFor="sub-notes">
              Observações (opcional)
            </label>
            <div className={`${inputWrap} h-auto py-2.5`}>
              <textarea
                id="sub-notes"
                className={`${input} min-h-14 resize-y`}
                placeholder="Ex.: conta compartilhada com a família"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={500}
              />
            </div>
          </div>
        </fieldset>

        {error && (
          <div className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg" role="alert">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.25 border-t border-border pt-4">
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            Cancelar
          </button>
          <button type="submit" className={`${btnAccent} disabled:opacity-65`} disabled={pending}>
            {pending && (
              <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            {mode === "new" ? "Adicionar assinatura" : mode === "edit" ? "Salvar alterações" : "Reativar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
