"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { DatePicker } from "@/components/ui/DatePicker";
import { MerchantSelect } from "@/components/merchants/MerchantSelect";
import { TagInput } from "@/components/tags/TagInput";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { createCardExpense } from "@/lib/actions/cards";
import { todayIso } from "@/lib/dates";
import type { MerchantDTO } from "@/lib/merchants/types";
import type { TagRef } from "@/lib/tag-math";
import type { CategoryOption } from "@/lib/transactions";
import { btn, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

interface CardExpenseModalProps {
  cardId: string;
  cardName: string;
  categories: CategoryOption[];
  tags: TagRef[];
  onClose: () => void;
}

export function CardExpenseModal({ cardId, cardName, categories, tags, onClose }: CardExpenseModalProps) {
  const router = useRouter();
  const t = useTranslations("cards.expense");
  const tc = useTranslations("common");
  const [description, setDescription] = useState("");
  const [merchant, setMerchant] = useState<MerchantDTO | null>(null);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIso());
  const [categoryId, setCategoryId] = useState("");
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      await createCardExpense({
        cardId,
        categoryId,
        description,
        amount: Number(amount.replace(",", ".")),
        date,
        merchantId: merchant?.id ?? null,
        tagIds,
        notes,
      });
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : tc("errors.generic"));
      setPending(false);
    }
  };

  const categoryOptions = categories.map((c) => ({ value: c.id, label: c.name }));

  return (
    <Modal title={t("title", { card: cardName })} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className={field}>
          <label className={fieldLabel} htmlFor="exp-desc">
            <span>{t("description")}</span>
          </label>
          <div className={inputWrap}>
            <input
              className={input}
              id="exp-desc"
              placeholder={t("descriptionPlaceholder")}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              maxLength={80}
            />
          </div>
        </div>
        <MerchantSelect value={merchant} onChange={setMerchant} description={description} />

        <div className="grid grid-cols-2 gap-3">
          <CurrencyInput
            id="exp-amount"
            label={t("amount")}
            value={amount}
            onValueChange={setAmount}
            min={0.01}
            required
          />
          <div className={field}>
            <label className={fieldLabel} htmlFor="exp-date">
              <span>{t("date")}</span>
            </label>
            <DatePicker id="exp-date" value={date} onChange={setDate} required />
          </div>
        </div>

        <FieldSelect
          id="exp-category"
          label={t("category")}
          value={categoryId}
          options={categoryOptions}
          onChange={setCategoryId}
          emptyLabel={t("uncategorized")}
        />
        <TagInput id="exp-tags" tags={tags} value={tagIds} onChange={setTagIds} disabled={pending} />
        <div className={field}>
          <label className={fieldLabel} htmlFor="exp-notes">
            <span>{t("notes")}</span>
          </label>
          <textarea
            id="exp-notes"
            className="min-h-20 w-full resize-y rounded-field bg-surface-2 px-3.5 py-2.5 text-sm leading-relaxed text-text ring-1 ring-transparent outline-none placeholder:text-faint focus:bg-surface focus:ring-accent disabled:opacity-60"
            value={notes}
            maxLength={1000}
            rows={Math.min(6, Math.max(2, notes.split("\n").length))}
            placeholder={t("notesPlaceholder")}
            disabled={pending}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>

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
            {t("submit")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
