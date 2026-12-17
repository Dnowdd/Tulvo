"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { motion } from "motion/react";
import { ReceiptScan } from "@/components/extrato/ReceiptScan";
import { MerchantSelect } from "@/components/merchants/MerchantSelect";
import { TagInput } from "@/components/tags/TagInput";
import { Modal } from "@/components/ui/Modal";
import { DatePicker } from "@/components/ui/DatePicker";
import { Icon } from "@/components/ui/Icon";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { SearchableSelect, type SearchableOption } from "@/components/ui/SearchableSelect";
import { Segmented } from "@/components/ui/Segmented";
import { useToast } from "@/components/ui/ToastProvider";
import {
  convertToTransfer,
  createTransaction,
  createTransfer,
  listTransferCounterparts,
  updateTransaction,
  type TransferCounterpart,
} from "@/lib/actions/transactions";
import { draftTransactionFromText, type ScannedReceipt } from "@/lib/actions/ai";
import type { ReceiptField } from "@/lib/ai/receipt";
import { createCardExpense } from "@/lib/actions/cards";
import { guardarCofrinho, resgatarCofrinho } from "@/lib/actions/cofrinhos";
import { todayIso } from "@/lib/dates";
import { fmt } from "@/lib/format";
import type { MerchantDTO } from "@/lib/merchants/types";
import type { TagRef } from "@/lib/tag-math";
import type { AccountOption, CategoryOption } from "@/lib/transactions";
import type { CardOption, CofrinhoOption } from "@/lib/statement-options";
import { btn, btnAccent, field, fieldLabel, inputWrap, link } from "@/lib/ui";

const input = "min-w-0 w-full flex-1 bg-transparent text-sm font-medium text-text outline-none placeholder:text-faint";
type Mode = "ENTRADA" | "SAIDA" | "TRANSFERENCIA";
type TransferKind = "accounts" | "deposit" | "withdraw";

export interface EditableEntry {
  id: string;
  kind: "ENTRADA" | "SAIDA";
  description: string;
  notes: string | null;
  amount: number;
  date: string;
  accountId: string;
  categoryId: string | null;
  merchant?: MerchantDTO | null;
  tags?: TagRef[];
}

interface TransactionModalProps {
  accounts: AccountOption[];
  categories: CategoryOption[];
  cards?: CardOption[];
  cofrinhos?: CofrinhoOption[];
  tags?: TagRef[];
  editing?: EditableEntry;
  duplicating?: EditableEntry;
  initialDate?: string;
  initialAccountId?: string;
  onClose: () => void;
  onSuccess?: (message: string, source: "tx" | "card") => void;
  ai?: boolean;
  receiptFile?: File | null;
  scanRequested?: boolean;
}

export function TransactionModal({
  accounts,
  categories,
  cards = [],
  cofrinhos = [],
  tags = [],
  editing,
  duplicating,
  initialDate,
  initialAccountId,
  onClose,
  onSuccess,
  ai = false,
  receiptFile = null,
  scanRequested = false,
}: TransactionModalProps) {
  const t = useTranslations("extrato.modal");
  const tc = useTranslations("common");
  const router = useRouter();
  const toast = useToast();
  const modeOptions = [
    { value: "SAIDA", label: t("modes.expense"), icon: "arrow" },
    { value: "ENTRADA", label: t("modes.income"), icon: "arrow-down" },
    { value: "TRANSFERENCIA", label: t("modes.transfer"), icon: "transfer" },
  ] as const;
  const paymentOptions = [
    { value: "account", label: t("payment.account") },
    { value: "card", label: t("payment.card") },
  ] as const;
  const transferOptions = [
    { value: "accounts", label: t("transferKinds.accounts") },
    { value: "deposit", label: t("transferKinds.deposit") },
    { value: "withdraw", label: t("transferKinds.withdraw") },
  ] as const;
  const initial = editing ?? duplicating;
  const [mode, setMode] = useState<Mode>(initial?.kind ?? "SAIDA");
  const [payment, setPayment] = useState<"account" | "card">(
    !initial && !accounts.length && cards.length ? "card" : "account",
  );
  const [transferKind, setTransferKind] = useState<TransferKind>(accounts.length > 1 ? "accounts" : "deposit");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [date, setDate] = useState(initial?.date ?? initialDate ?? todayIso());
  const [accountId, setAccountId] = useState(initial?.accountId ?? initialAccountId ?? accounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(
    accounts.find((account) => account.id !== (initialAccountId ?? accounts[0]?.id))?.id ?? "",
  );
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [merchant, setMerchant] = useState<MerchantDTO | null>(initial?.merchant ?? null);
  const [tagIds, setTagIds] = useState<string[]>(initial?.tags?.map((tag) => tag.id) ?? []);
  const knownTags = [...tags, ...(initial?.tags ?? []).filter((tag) => !tags.some((item) => item.id === tag.id))];
  const [cardId, setCardId] = useState(cards[0]?.id ?? "");
  const [cofrinhoId, setCofrinhoId] = useState(cofrinhos[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [counterparts, setCounterparts] = useState<TransferCounterpart[]>([]);
  const [counterpartId, setCounterpartId] = useState("");
  const [aiText, setAiText] = useState("");
  const [aiPending, setAiPending] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(Boolean(ai && receiptFile));
  const [scanned, setScanned] = useState(false);
  const [review, setReview] = useState<ReceiptField[]>([]);
  const [notes, setNotes] = useState("");
  const clearReview = (field: ReceiptField) => setReview((current) => current.filter((item) => item !== field));
  const reviewMark = (field: ReceiptField) =>
    review.includes(field) ? "-m-1 rounded-[18px] bg-warn-soft p-1 ring-2 ring-warn/60" : "";

  const applyReceipt = (receipt: ScannedReceipt) => {
    setMode(receipt.kind);
    setDescription(receipt.description);
    setAmount(receipt.amount !== null ? receipt.amount.toFixed(2) : "");
    setDate(receipt.date);
    if (receipt.kind === "SAIDA" && receipt.payment === "card" && cards.length) {
      setPayment("card");
      if (receipt.cardId) setCardId(receipt.cardId);
    } else {
      setPayment("account");
      if (receipt.accountId) setAccountId(receipt.accountId);
    }
    setCategoryId(receipt.categoryId ?? "");
    setMerchant(receipt.merchant);
    setNotes(receipt.notes ?? "");
    setReview(receipt.review);
    setScanned(true);
    setError(null);
  };

  const fillWithAi = async () => {
    if (aiPending || aiText.trim().length < 3) return;
    setAiPending(true);
    setAiError(null);
    const result = await draftTransactionFromText(aiText);
    setAiPending(false);
    if (!result.ok) return setAiError(result.error);
    const draft = result.data;
    setMode(draft.kind);
    setDescription(draft.description);
    if (draft.amount > 0) setAmount(String(draft.amount));
    setDate(draft.date);
    if (draft.accountId) setAccountId(draft.accountId);
    setCategoryId(draft.categoryId ?? "");
    if (draft.kind === "SAIDA" && draft.payment === "card" && draft.cardId) {
      setPayment("card");
      setCardId(draft.cardId);
    } else {
      setPayment("account");
    }
    setError(null);
    setAiText("");
  };
  const submitLock = useRef(false);
  const isCard = mode === "SAIDA" && payment === "card" && !editing;
  const isTransfer = mode === "TRANSFERENCIA";
  const converting = Boolean(editing) && isTransfer;
  const editingOutgoing = editing?.kind !== "ENTRADA";
  const otherAccountId = converting ? (editingOutgoing ? toAccountId : accountId) : "";
  const fromId = converting ? (editingOutgoing ? editing!.accountId : accountId) : accountId;
  const toId = converting ? (editingOutgoing ? toAccountId : editing!.accountId) : toAccountId;

  useEffect(() => {
    if (!editing || !converting || !otherAccountId) return;
    const value = Number(amount.replace(",", "."));
    if (!Number.isFinite(value) || value < 0.01 || !date) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const found = await listTransferCounterparts(editing.id, {
          fromAccountId: fromId,
          toAccountId: toId,
          amount: value,
          date,
        });
        if (!active) return;
        setCounterparts(found);
        setCounterpartId((current) => (found.some((item) => item.id === current) ? current : (found[0]?.id ?? "")));
      } catch {
        if (active) setCounterparts([]);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [editing, converting, otherAccountId, fromId, toId, amount, date]);
  const title = editing ? t("title.edit") : duplicating ? t("title.duplicate") : t("title.new");
  const missing =
    isCard && !cards.length
      ? { text: t("missing.card.text"), href: "/cartoes", action: t("missing.card.action") }
      : !isCard && !accounts.length
        ? { text: t("missing.account.text"), href: "/contas", action: t("missing.account.action") }
        : isTransfer && transferKind === "accounts" && accounts.length < 2
          ? { text: t("missing.transfer.text"), href: "/contas", action: t("missing.transfer.action") }
          : isTransfer && transferKind !== "accounts" && !cofrinhos.length
            ? { text: t("missing.cofrinho.text"), href: "/cofrinhos", action: t("missing.cofrinho.action") }
            : null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitLock.current || missing) return;
    setError(null);
    const value = Number(amount.replace(",", "."));
    if (!Number.isFinite(value) || value < 0.01 || value > 999_999_999) {
      setError(t("validation.amountRange"));
      return;
    }
    if (!isTransfer && !description.trim()) {
      setError(t("validation.description"));
      return;
    }
    if (isCard ? !cards.some((card) => card.id === cardId) : !accounts.some((account) => account.id === accountId)) {
      setError(isCard ? t("validation.card") : t("validation.account"));
      return;
    }
    if (
      isTransfer &&
      transferKind === "accounts" &&
      (fromId === toId ||
        !accounts.some((account) => account.id === fromId) ||
        !accounts.some((account) => account.id === toId))
    ) {
      setError(t("validation.differentAccounts"));
      return;
    }
    if (isTransfer && transferKind !== "accounts" && !cofrinhos.some((cofrinho) => cofrinho.id === cofrinhoId)) {
      setError(t("validation.cofrinho"));
      return;
    }
    if (!isTransfer && categoryId && !categories.some((category) => category.id === categoryId)) {
      setError(t("validation.category"));
      return;
    }
    submitLock.current = true;
    setPending(true);
    try {
      let message: string;
      if (editing && converting) {
        await convertToTransfer(editing.id, {
          fromAccountId: fromId,
          toAccountId: toId,
          amount: value,
          date,
          counterpartId: counterparts.some((item) => item.id === counterpartId) ? counterpartId : undefined,
        });
        message = t("toast.converted");
      } else if (editing) {
        await updateTransaction(editing.id, {
          accountId,
          categoryId,
          description: description.trim(),
          amount: value,
          kind: mode as "ENTRADA" | "SAIDA",
          date,
          merchantId: merchant?.id ?? null,
          tagIds,
        });
        message = t("toast.updated");
      } else if (isCard) {
        await createCardExpense({
          cardId,
          categoryId,
          description: description.trim(),
          amount: value,
          date,
          merchantId: merchant?.id ?? null,
          tagIds,
        });
        message = t("toast.cardAdded");
      } else if (isTransfer) {
        if (transferKind === "deposit") await guardarCofrinho(cofrinhoId, value, accountId, date);
        else if (transferKind === "withdraw") await resgatarCofrinho(cofrinhoId, value, accountId, date);
        else await createTransfer({ fromAccountId: accountId, toAccountId, amount: value, date });
        message =
          transferKind === "deposit"
            ? t("toast.deposited")
            : transferKind === "withdraw"
              ? t("toast.withdrawn")
              : t("toast.transferred");
      } else {
        await createTransaction({
          accountId,
          categoryId,
          description: description.trim(),
          amount: value,
          kind: mode as "ENTRADA" | "SAIDA",
          date,
          merchantId: merchant?.id ?? null,
          tagIds,
          notes: scanned ? notes : null,
        });
        message = duplicating ? t("toast.duplicated") : t("toast.created");
      }
      toast(message);
      onClose();
      onSuccess?.(message, isCard ? "card" : "tx");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("saveFailed"));
      submitLock.current = false;
      setPending(false);
    }
  };

  const accountOptions = accounts.map((account) => ({
    value: account.id,
    label: account.name,
    sublabel: account.bank,
  }));
  if (accountId && !accounts.some((account) => account.id === accountId))
    accountOptions.unshift({
      value: accountId,
      label: t("unavailable.account"),
      sublabel: t("unavailable.accountHint"),
    });
  const categoryOptions: SearchableOption[] = categories.map((category) => ({
    value: category.id,
    label: category.name,
    hue: category.hue,
  }));
  if (categoryId && !categories.some((category) => category.id === categoryId))
    categoryOptions.unshift({ value: categoryId, label: t("unavailable.category") });
  const availableModes = modeOptions.filter((option) => option.value !== "TRANSFERENCIA" || !duplicating);
  const submitLabel = editing
    ? tc("actions.saveChanges")
    : isCard
      ? t("submit.card")
      : duplicating
        ? t("submit.duplicate")
        : isTransfer
          ? transferKind === "deposit"
            ? t("submit.deposit")
            : transferKind === "withdraw"
              ? t("submit.withdraw")
              : t("submit.transfer")
          : t("submit.create");

  return (
    <Modal
      title={title}
      description={duplicating ? t("description.duplicate") : editing ? t("description.edit") : t("description.new")}
      onClose={onClose}
      busy={pending}
      wide
    >
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} aria-busy={pending}>
        {!initial && (
          <ReceiptScan
            ai={ai}
            initialFile={receiptFile}
            requested={scanRequested}
            onScanned={applyReceipt}
            onBusyChange={setScanning}
          />
        )}
        {scanned && (
          <p
            className={`rounded-lg px-3 py-2.5 text-xs leading-relaxed ${review.length ? "bg-warn-soft text-text" : "bg-accent-soft text-accent-soft-text"}`}
          >
            {review.length ? t("scan.review") : t("scan.done")}
          </p>
        )}
        {ai && !initial && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="tx-ai" className="text-[13px] font-semibold text-muted">
              {t("ai.label")}
            </label>
            <div className="flex gap-2">
              <div className={`${inputWrap} flex-1`}>
                <span className="text-accent-soft-text">
                  <Icon name="sparkle" size={16} />
                </span>
                <input
                  id="tx-ai"
                  className={input}
                  placeholder={t("ai.placeholder")}
                  value={aiText}
                  maxLength={300}
                  onChange={(event) => setAiText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void fillWithAi();
                    }
                  }}
                />
              </div>
              <button
                type="button"
                className={btn}
                onClick={() => void fillWithAi()}
                disabled={aiPending || aiText.trim().length < 3}
              >
                {aiPending ? t("ai.reading") : t("ai.fill")}
              </button>
            </div>
            {aiError && (
              <p role="alert" className="text-[12.5px] font-semibold text-neg">
                {aiError}
              </p>
            )}
          </div>
        )}
        <fieldset disabled={pending || scanning} className="flex min-w-0 flex-col gap-4 disabled:opacity-70">
          <div
            className={`flex gap-1 rounded-full bg-surface-2 p-1 ${review.includes("kind") ? "ring-2 ring-warn/60" : ""}`}
            role="group"
            aria-label={t("typeGroup")}
          >
            {availableModes.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={mode === option.value}
                className={`relative flex min-h-10 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-1.5 text-[13px] font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent ${mode === option.value ? "text-ink-text" : "text-muted hover:text-text"}`}
                onClick={() => {
                  setMode(option.value);
                  clearReview("kind");
                  setError(null);
                  if (editing && option.value === "TRANSFERENCIA") {
                    setTransferKind("accounts");
                    setAccountId(editing.accountId);
                    setToAccountId(accounts.find((account) => account.id !== editing.accountId)?.id ?? "");
                  }
                }}
              >
                {mode === option.value && (
                  <motion.span
                    layoutId="tx-mode"
                    className="absolute inset-0 rounded-full bg-ink"
                    transition={{ type: "spring", stiffness: 500, damping: 38 }}
                  />
                )}
                <span className="relative hidden sm:inline">
                  <Icon name={option.icon} size={14} />
                </span>
                <span className="relative">{option.label}</span>
              </button>
            ))}
          </div>
          {mode === "SAIDA" && !editing && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted">{t("whereToPost")}</span>
              <Segmented
                value={payment}
                options={paymentOptions}
                onChange={(next) => {
                  setPayment(next);
                  clearReview("payment");
                  setError(null);
                }}
              />
            </div>
          )}
          {isTransfer && !editing && (
            <div className="flex flex-col items-start gap-2">
              <span className="text-xs text-muted">{t("transferType")}</span>
              <Segmented
                value={transferKind}
                options={transferOptions}
                onChange={(next) => {
                  setTransferKind(next);
                  setError(null);
                }}
              />
            </div>
          )}
          {missing ? (
            <div className="rounded-xl bg-surface-2 p-4 text-sm leading-relaxed text-muted">
              <p>{missing.text}</p>
              <Link className={`${link} mt-2`} href={missing.href} prefetch={false}>
                {missing.action}
                <Icon name="external" size={13} />
              </Link>
            </div>
          ) : (
            <>
              {!isTransfer && (
                <div className={`${field} ${reviewMark("description")}`}>
                  <label className={fieldLabel} htmlFor="tx-desc">
                    {t("fields.description")}
                  </label>
                  <div className={inputWrap}>
                    <input
                      data-autofocus
                      className={input}
                      id="tx-desc"
                      placeholder={
                        mode === "ENTRADA"
                          ? t("fields.descriptionPlaceholderIncome")
                          : t("fields.descriptionPlaceholderExpense")
                      }
                      value={description}
                      onChange={(event) => {
                        setDescription(event.target.value);
                        clearReview("description");
                      }}
                      required
                      maxLength={80}
                    />
                  </div>
                </div>
              )}
              {!isTransfer && <MerchantSelect value={merchant} onChange={setMerchant} description={description} />}
              {editing?.notes && (
                <dl className="rounded-field bg-surface-2 px-3.5 py-3">
                  <dt className="text-sm font-semibold text-text">{t("fields.notes")}</dt>
                  <dd className="mt-1 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap text-muted">
                    {editing.notes}
                  </dd>
                </dl>
              )}
              <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
                <div className={reviewMark("amount")}>
                  <CurrencyInput
                    id="tx-amount"
                    label={t("fields.amount")}
                    value={amount}
                    onValueChange={(next) => {
                      setAmount(next);
                      clearReview("amount");
                    }}
                    min={0.01}
                    required
                  />
                </div>
                <div className={`${field} ${reviewMark("date")}`}>
                  <label className={fieldLabel} htmlFor="tx-date">
                    {t("fields.date")}
                  </label>
                  <DatePicker
                    id="tx-date"
                    value={date}
                    onChange={(next) => {
                      setDate(next);
                      clearReview("date");
                    }}
                    required
                  />
                </div>
              </div>
              {converting ? (
                <ConvertFields
                  outgoing={editingOutgoing}
                  accountName={
                    accounts.find((account) => account.id === editing!.accountId)?.name ?? t("convert.originalAccount")
                  }
                  otherAccountId={editingOutgoing ? toAccountId : accountId}
                  accountOptions={accountOptions.filter((option) => option.value !== editing!.accountId)}
                  onOtherAccount={(next) => (editingOutgoing ? setToAccountId(next) : setAccountId(next))}
                  counterparts={counterparts}
                  counterpartId={counterpartId}
                  onCounterpart={setCounterpartId}
                />
              ) : isTransfer ? (
                <>
                  <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
                    {transferKind === "withdraw" && (
                      <SearchableSelect
                        id="tx-box"
                        label={t("fields.sourceCofrinho")}
                        value={cofrinhoId}
                        options={cofrinhos.map((cofrinho) => ({ value: cofrinho.id, label: cofrinho.name }))}
                        onChange={setCofrinhoId}
                        required
                      />
                    )}
                    <SearchableSelect
                      id="tx-from"
                      label={transferKind === "withdraw" ? t("fields.destinationAccount") : t("fields.sourceAccount")}
                      value={accountId}
                      options={accountOptions}
                      onChange={(next) => {
                        setAccountId(next);
                        if (next === toAccountId)
                          setToAccountId(accounts.find((account) => account.id !== next)?.id ?? "");
                      }}
                      required
                    />
                    {transferKind === "accounts" ? (
                      <SearchableSelect
                        id="tx-to"
                        label={t("fields.destinationAccount")}
                        value={toAccountId}
                        options={accountOptions.filter((option) => option.value !== accountId)}
                        onChange={setToAccountId}
                        required
                      />
                    ) : (
                      transferKind === "deposit" && (
                        <SearchableSelect
                          id="tx-box"
                          label={t("fields.destinationCofrinho")}
                          value={cofrinhoId}
                          options={cofrinhos.map((cofrinho) => ({ value: cofrinho.id, label: cofrinho.name }))}
                          onChange={setCofrinhoId}
                          required
                        />
                      )
                    )}
                  </div>
                  <p className="rounded-lg bg-accent-soft px-3 py-2.5 text-xs leading-relaxed text-accent-soft-text">
                    {transferKind === "deposit"
                      ? t("hints.deposit")
                      : transferKind === "withdraw"
                        ? t("hints.withdraw")
                        : t("hints.accounts")}
                  </p>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
                    <div className={reviewMark("payment")}>
                      {isCard ? (
                        <SearchableSelect
                          id="tx-card"
                          label={t("fields.card")}
                          value={cardId}
                          options={cards.map((card) => ({
                            value: card.id,
                            label: card.name,
                            sublabel: [card.brand, card.last4 ? `•••• ${card.last4}` : ""].filter(Boolean).join(" · "),
                          }))}
                          onChange={(next) => {
                            setCardId(next);
                            clearReview("payment");
                          }}
                          required
                        />
                      ) : (
                        <SearchableSelect
                          id="tx-account"
                          label={t("fields.account")}
                          value={accountId}
                          options={accountOptions}
                          onChange={(next) => {
                            setAccountId(next);
                            clearReview("payment");
                          }}
                          required
                        />
                      )}
                    </div>
                    <div className={reviewMark("category")}>
                      <SearchableSelect
                        id="tx-category"
                        label={t("fields.category")}
                        value={categoryId}
                        options={categoryOptions}
                        onChange={(next) => {
                          setCategoryId(next);
                          clearReview("category");
                        }}
                        emptyLabel={t("fields.noCategory")}
                      />
                    </div>
                  </div>
                  {scanned && (
                    <div className={field}>
                      <label className={fieldLabel} htmlFor="tx-notes">
                        {t("fields.notes")}
                      </label>
                      <textarea
                        id="tx-notes"
                        className="min-h-20 w-full resize-y rounded-field bg-surface-2 px-3.5 py-2.5 text-sm leading-relaxed text-text ring-1 ring-transparent outline-none placeholder:text-faint focus:bg-surface focus:ring-accent disabled:opacity-60"
                        value={notes}
                        maxLength={1000}
                        rows={Math.min(6, Math.max(2, notes.split("\n").length))}
                        placeholder={t("scan.notesPlaceholder")}
                        disabled={isCard}
                        onChange={(event) => setNotes(event.target.value)}
                      />
                      {isCard && <p className="text-xs text-muted">{t("scan.notesCard")}</p>}
                    </div>
                  )}
                  <TagInput id="tx-tags" tags={knownTags} value={tagIds} onChange={setTagIds} disabled={pending} />
                  {isCard && (
                    <p className="rounded-lg bg-surface-2 px-3 py-2.5 text-xs leading-relaxed text-muted">
                      {t("hints.card")}
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </fieldset>
        {error && (
          <div className="rounded-field bg-neg-soft px-3 py-2.5 text-[13px] text-neg" role="alert">
            {error}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <button type="button" className={`${btn} disabled:opacity-60`} onClick={onClose} disabled={pending}>
            {tc("actions.cancel")}
          </button>
          {!missing && (
            <button
              type="submit"
              className={`${btnAccent} justify-center disabled:cursor-wait disabled:opacity-65`}
              disabled={pending}
            >
              {pending ? (
                <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : (
                <Icon name="check" size={15} />
              )}
              {pending ? tc("actions.saving") : submitLabel}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

function ConvertFields({
  outgoing,
  accountName,
  otherAccountId,
  accountOptions,
  onOtherAccount,
  counterparts,
  counterpartId,
  onCounterpart,
}: {
  outgoing: boolean;
  accountName: string;
  otherAccountId: string;
  accountOptions: SearchableOption[];
  onOtherAccount: (id: string) => void;
  counterparts: TransferCounterpart[];
  counterpartId: string;
  onCounterpart: (id: string) => void;
}) {
  const t = useTranslations("extrato.modal");
  const locale = useLocale();
  const dateLabel = (iso: string) => {
    const [year, month, day] = iso.split("-");
    return locale === "en-US" ? `${month}/${day}/${year}` : `${day}/${month}/${year}`;
  };
  return (
    <>
      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
        <div className={field}>
          <span className={fieldLabel}>{outgoing ? t("fields.sourceAccount") : t("fields.destinationAccount")}</span>
          <div className={`${inputWrap} text-sm font-medium text-muted`}>{accountName}</div>
        </div>
        <SearchableSelect
          id="tx-other"
          label={outgoing ? t("fields.destinationAccount") : t("fields.sourceAccount")}
          value={otherAccountId}
          options={accountOptions}
          onChange={onOtherAccount}
          required
        />
      </div>
      {counterparts.length > 0 && (
        <SearchableSelect
          id="tx-counterpart"
          label={outgoing ? t("convert.incomingOnDestination") : t("convert.outgoingOnSource")}
          value={counterpartId}
          options={[
            ...counterparts.map((item) => ({
              value: item.id,
              label: item.description,
              sublabel: `${dateLabel(item.date)} · ${fmt(item.amount)}`,
            })),
            { value: "", label: t("convert.createNew") },
          ]}
          onChange={onCounterpart}
          hint={t("convert.hint")}
        />
      )}
      <p className="rounded-lg bg-accent-soft px-3 py-2.5 text-xs leading-relaxed text-accent-soft-text">
        {counterpartId && counterparts.some((item) => item.id === counterpartId)
          ? t("convert.joinNote")
          : t("convert.createNote")}
      </p>
    </>
  );
}
