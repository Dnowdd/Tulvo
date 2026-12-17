"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { Modal } from "@/components/ui/Modal";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { createBudget, deleteBudget, updateBudget } from "@/lib/actions/budgets";
import type { BudgetCategoryOption, BudgetDTO } from "@/lib/budgets";
import { btn } from "@/lib/ui";

interface BudgetModalProps {
  budget: BudgetDTO | null;
  categories: BudgetCategoryOption[];
  onClose: () => void;
}

export function BudgetModal({ budget, categories, onClose }: BudgetModalProps) {
  const router = useRouter();
  const t = useTranslations("budgets.modal");
  const tc = useTranslations("common");
  const [categoryId, setCategoryId] = useState(
    budget?.categoryId ?? categories.find((category) => !category.budgeted)?.id ?? "",
  );
  const [limit, setLimit] = useState(budget ? String(budget.limit) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const options = categories.map((category) => {
    const taken = category.budgeted && category.id !== budget?.categoryId;
    return {
      value: category.id,
      label: category.name,
      hue: category.hue,
      sublabel: taken ? t("alreadyBudgeted") : undefined,
      disabled: taken,
    };
  });
  const available = options.some((option) => !option.disabled);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    const input = { categoryId, limit: Number(limit.replace(",", ".")) || 0 };
    try {
      if (budget) await updateBudget(budget.id, input);
      else await createBudget(input);
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : tc("errors.generic"));
      setPending(false);
    }
  };

  if (confirmDelete && budget) {
    return (
      <ConfirmDialog
        title={t("deleteTitle")}
        description={<>{t("deleteDescription", { name: budget.categoryName })}</>}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deleteBudget(budget.id);
          router.refresh();
          onClose();
        }}
      />
    );
  }

  return (
    <Modal title={budget ? t("editTitle") : t("newTitle")} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <SearchableSelect
          id="budget-category"
          label={t("fields.category")}
          value={categoryId}
          options={options}
          onChange={setCategoryId}
          placeholder={t("fields.categoryPlaceholder")}
          disabled={pending}
          required
          hint={!available ? <span className="text-[11.5px] text-faint">{t("noCategories")}</span> : undefined}
        />
        <CurrencyInput
          id="budget-limit"
          label={t("fields.limit")}
          value={limit}
          onValueChange={setLimit}
          min={0.01}
          required
          hint={<span className="text-[11.5px] leading-snug text-faint">{t("fields.limitHint")}</span>}
        />

        {error && (
          <div
            className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg"
            role="alert"
          >
            {error}
          </div>
        )}

        <div className="mt-1.5 flex items-center gap-2.25">
          {budget && (
            <button
              type="button"
              className={`${btn} text-neg`}
              onClick={() => setConfirmDelete(true)}
              disabled={pending}
            >
              {tc("actions.delete")}
            </button>
          )}
          <div className="flex-1" />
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
            {budget ? tc("actions.save") : t("create")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
