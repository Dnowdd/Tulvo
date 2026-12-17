"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { Segmented } from "@/components/ui/Segmented";
import { useToast } from "@/components/ui/ToastProvider";
import { saveTaxCategories } from "@/lib/actions/tax";
import type { TaxCategoryOption } from "@/lib/tax-types";
import { btn, btnBrand } from "@/lib/ui";

type Choice = "none" | "health" | "education";

interface TaxCategoriesModalProps {
  categories: TaxCategoryOption[];
  suggested: boolean;
  onClose: () => void;
}

export function TaxCategoriesModal({ categories, suggested, onClose }: TaxCategoriesModalProps) {
  const t = useTranslations("tax.view.mapping");
  const tErrors = useTranslations("tax.errors");
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>(() =>
    Object.fromEntries(categories.map((category) => [category.id, category.role ?? "none"])),
  );

  const options = [
    { value: "none" as const, label: t("none") },
    { value: "health" as const, label: t("health") },
    { value: "education" as const, label: t("education") },
  ];

  const save = () => {
    setError(null);
    const pick = (role: Choice) => Object.keys(choices).filter((id) => choices[id] === role);
    startTransition(async () => {
      try {
        const result = await saveTaxCategories({ health: pick("health"), education: pick("education") });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast(t("saved"));
        onClose();
      } catch {
        setError(tErrors("saveFailed"));
      }
    });
  };

  return (
    <Modal title={t("title")} description={t("description")} onClose={onClose} busy={pending}>
      <div className="flex flex-col gap-3.75">
        {suggested && categories.length > 0 && (
          <p className="rounded-field bg-accent-soft px-3.25 py-2.5 text-[12.5px] leading-[1.45] text-accent-soft-text">
            {t("suggested")}
          </p>
        )}
        {categories.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-muted">{t("empty")}</p>
        ) : (
          <ul className="-mx-1 flex max-h-[52vh] flex-col overflow-y-auto px-1">
            {categories.map((category) => (
              <li
                key={category.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-border/60 py-2.5 last:border-0"
              >
                <span className="min-w-0 truncate text-[13.5px] font-semibold text-text">{category.name}</span>
                <Segmented
                  value={choices[category.id]}
                  options={options}
                  onChange={(value) => setChoices((current) => ({ ...current, [category.id]: value }))}
                />
              </li>
            ))}
          </ul>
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
            {t("cancel")}
          </button>
          {categories.length > 0 && (
            <button type="button" className={btnBrand} onClick={save} disabled={pending}>
              {pending && (
                <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
              )}
              {t("save")}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
