"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { btn } from "@/lib/ui";

export function PluggyHistoryLink({ fromCards = false }: { fromCards?: boolean }) {
  const t = useTranslations("pluggyHistory");
  return (
    <Link
      href={{ pathname: "/open-finance/history", query: fromCards ? { from: "cards" } : undefined }}
      className={btn}
    >
      <Icon name="list" size={16} />
      {t("title")}
    </Link>
  );
}
