"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { PluggyHistoryLink } from "@/components/pluggy/PluggyHistoryLink";
import { PluggyReviewLink } from "@/components/pluggy/PluggyReviewLink";
import { Icon } from "@/components/ui/Icon";
import { btn, link } from "@/lib/ui";

export type ConnectionsOrigin = "accounts" | "cards" | "settings";

export function PluggyConnectionsLink({ from = "accounts" }: { from?: ConnectionsOrigin }) {
  const t = useTranslations("pluggyConnections");
  return (
    <Link
      href={{ pathname: "/open-finance/connections", query: from === "accounts" ? undefined : { from } }}
      className={from === "settings" ? `${btn} w-fit` : `${link} min-h-10 px-3 text-sm`}
    >
      <Icon name="plug" size={15} />
      {t("link")}
    </Link>
  );
}

export function PluggyManagementLinks({ fromCards = false }: { fromCards?: boolean }) {
  const t = useTranslations("pluggyConnections");
  const international = useTranslations("pluggyInternational");
  return (
    <nav aria-label={t("managementNav")} className="flex flex-wrap items-center gap-1.5">
      <PluggyConnectionsLink from={fromCards ? "cards" : "accounts"} />
      <PluggyHistoryLink fromCards={fromCards} />
      <PluggyReviewLink fromCards={fromCards} />
      {!fromCards && (
        <Link href="/open-finance/international" className={`${link} min-h-10 px-3 text-sm`}>
          {international("title")}
        </Link>
      )}
    </nav>
  );
}
