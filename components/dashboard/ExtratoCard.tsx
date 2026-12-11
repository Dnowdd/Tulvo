import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MerchantLogo } from "@/components/merchants/MerchantLogo";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { RecentEntry } from "@/lib/dashboard";
import { card, txIco, txRow } from "@/lib/ui";

interface ExtratoCardProps {
  recent: RecentEntry[];
}

function tone(kind: RecentEntry["kind"]) {
  if (kind === "ENTRADA") return { icon: "arrow-down" as const, cls: "bg-pos-soft text-pos" };
  if (kind === "MOVIMENTACAO") return { icon: "transfer" as const, cls: "bg-accent-soft text-accent-soft-text" };
  return { icon: "arrow" as const, cls: "bg-surface-2 text-muted" };
}

export async function ExtratoCard({ recent }: ExtratoCardProps) {
  const [t, td] = await Promise.all([getTranslations("dashboard.recent"), getTranslations("dashboard")]);
  return (
    <section className={`${card} h-full`}>
      <CardLabel action={t("action")} href="/extrato" icon={<Icon name="list" size={15} />}>
        {t("title")}
      </CardLabel>
      {recent.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-10 text-center text-[13px] text-muted">
          {t("empty")}
        </div>
      ) : (
        <div className="flex flex-col">
          {recent.map((tx) => {
            const t = tone(tx.kind);
            return (
              <Link className={`${txRow} flex items-center gap-3`} key={tx.id} href="/extrato">
                {tx.merchant ? (
                  <MerchantLogo merchant={tx.merchant} size={36} />
                ) : (
                  <span className={`${txIco} ${t.cls}`}>
                    <Icon name={t.icon} size={15} sw={2} />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-text">{tx.description}</span>
                  <span className="block truncate text-[12.5px] text-faint">
                    {tx.categoryName ?? td("uncategorized")} · {tx.accountName}
                  </span>
                </span>
                <span className="flex flex-none flex-col items-end">
                  <Money
                    value={tx.amount}
                    size={14}
                    weight={650}
                    color={tx.amount > 0 ? "var(--pos)" : "var(--text)"}
                  />
                  <span className="text-[12px] text-faint">{tx.dayLabel}</span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
