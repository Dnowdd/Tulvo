"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { Segmented } from "@/components/ui/Segmented";
import { locales, type Locale } from "@/i18n/config";
import { setLocale } from "@/lib/actions/locale";

const shortNames: Record<Locale, string> = {
  "pt-BR": "Português",
  "en-US": "English",
};

export function LanguageSwitcher({ size = "sm" }: { size?: "sm" | "md" }) {
  const locale = useLocale();
  const router = useRouter();
  const [optimistic, setOptimistic] = useOptimistic(locale);
  const [, startTransition] = useTransition();

  const change = (next: Locale) => {
    if (next === optimistic) return;
    startTransition(async () => {
      setOptimistic(next);
      await setLocale(next);
      router.refresh();
    });
  };

  return (
    <Segmented
      value={optimistic}
      size={size}
      options={locales.map((value) => ({ value, label: shortNames[value] }))}
      onChange={change}
    />
  );
}
