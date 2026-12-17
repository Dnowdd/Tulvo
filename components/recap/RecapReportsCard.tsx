"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { LogoMark } from "@/components/brand/Logo";
import { Select } from "@/components/ui/Select";
import { btnBrand, card } from "@/lib/ui";

export function RecapReportsCard({ years, initial }: { years: number[]; initial: number }) {
  const t = useTranslations("recap.reports");
  const [year, setYear] = useState(String(initial));
  return (
    <section className={`${card} flex-row flex-wrap items-center gap-x-5 gap-y-4`} aria-labelledby="recap-card-title">
      <LogoMark size={44} />
      <div className="min-w-0 flex-1 basis-64">
        <h2 id="recap-card-title" className="text-[15px] font-semibold text-text">
          {t("title")}
        </h2>
        <p className="mt-1 max-w-150 text-[13px] text-muted">{t("body")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <Select value={year} options={years.map(String)} onChange={setYear} icon="calendar" label={t("year")} />
        <Link href={`/retrospectiva?ano=${year}&de=relatorios`} className={btnBrand}>
          {t("play", { year })}
        </Link>
      </div>
    </section>
  );
}
