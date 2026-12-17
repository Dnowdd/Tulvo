"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/ui/ToastProvider";
import { saveProviderTaxId } from "@/lib/actions/tax";
import { formatTaxId } from "@/lib/tax-math";

interface TaxIdFieldProps {
  payeeKey: string;
  payee: string;
  initial: string | null;
}

export function TaxIdField({ payeeKey, payee, initial }: TaxIdFieldProps) {
  const t = useTranslations("tax.view.payments");
  const tErrors = useTranslations("tax.errors");
  const toast = useToast();
  const [saved, setSaved] = useState(initial ? formatTaxId(initial) : "");
  const [value, setValue] = useState(saved);
  const [pending, startTransition] = useTransition();

  const commit = () => {
    if (value.trim() === saved) return;
    startTransition(async () => {
      try {
        const result = await saveProviderTaxId(payeeKey, value);
        if (!result.ok) {
          setValue(saved);
          toast(result.error);
          return;
        }
        setSaved(result.data);
        setValue(result.data);
        toast(result.data ? t("saved") : t("removed"));
      } catch {
        setValue(saved);
        toast(tErrors("saveFailed"));
      }
    });
  };

  return (
    <input
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          setValue(saved);
          event.currentTarget.blur();
        }
      }}
      disabled={pending}
      inputMode="numeric"
      maxLength={18}
      aria-label={t("taxIdAria", { name: payee })}
      placeholder={t("taxIdPlaceholder")}
      className={`h-8.5 w-full min-w-0 rounded-full bg-surface-2 px-3 text-[12.5px] text-text tabular-nums ring-1 ring-transparent transition outline-none placeholder:text-faint hover:ring-border focus:bg-surface focus:ring-accent disabled:opacity-60 sm:w-44 ${saved ? "font-semibold" : ""}`}
    />
  );
}
