"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { link } from "@/lib/ui";

export function PluggyReviewLink({ fromCards = false }: { fromCards?: boolean }) {
  const t = useTranslations("pluggyReview");
  return (
    <Link
      href={{ pathname: "/open-finance/review", query: fromCards ? { from: "cards" } : undefined }}
      className={`${link} min-h-10 px-3 text-sm focus-visible:outline-2 focus-visible:outline-accent`}
    >
      <Icon name="check" size={15} />
      {t("title")}
    </Link>
  );
}
