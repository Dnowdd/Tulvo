import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BankBadge } from "@/components/ui/BankBadge";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { BankAccountDTO } from "@/lib/account-types";
import { card, row } from "@/lib/ui";

interface ContasCardProps {
  accounts: BankAccountDTO[];
}

export async function ContasCard({ accounts }: ContasCardProps) {
  const t = await getTranslations("dashboard.accounts");
  const total = accounts.reduce((sum, account) => sum + account.balance, 0);
  return (
    <section className={`${card} h-full`}>
      <CardLabel action={t("viewAll")} href="/contas" icon={<Icon name="wallet" size={15} />}>
        {t("title")}
      </CardLabel>
      {accounts.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-4 text-center text-[13px] text-muted">
          {t("empty")}
        </div>
      ) : (
        <>
          <div className="mb-3">
            <Money value={total} size={30} weight={400} display />
            <div className="mt-0.5 text-[12.5px] text-faint">{t("summary", { count: accounts.length })}</div>
          </div>
          <div className="flex flex-1 flex-col gap-px">
            {accounts.slice(0, 4).map((account) => (
              <Link className={row} key={account.id} href={{ pathname: "/extrato", query: { conta: account.id } }}>
                <BankBadge bank={account.bank} hue={account.hue} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold text-text">{account.name}</div>
                  <div className="truncate text-xs text-faint">{account.bank}</div>
                </div>
                <Money value={account.balance} size={13.5} weight={600} />
              </Link>
            ))}
          </div>
        </>
      )}
      <Link
        className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-surface-2 text-[13px] font-semibold text-text transition-colors hover:bg-surface-hover active:scale-[0.98]"
        href="/contas"
      >
        <Icon name="plus" size={15} sw={2} />
        {t("add")}
      </Link>
    </section>
  );
}
