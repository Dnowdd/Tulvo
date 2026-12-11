import Link from "next/link";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import type { BankAccountDTO } from "@/lib/account-types";
import { BankBadge } from "@/components/ui/BankBadge";
import { card, row } from "@/lib/ui";

interface ContasCardProps {
  accounts: BankAccountDTO[];
}

export function ContasCard({ accounts }: ContasCardProps) {
  return (
    <section className={`${card} col-span-12 md:col-span-6 xl:col-span-4`}>
      <CardLabel action="Ver todas" href="/contas">
        Contas
      </CardLabel>
      {accounts.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-center text-[13px] text-faint">
          Nenhuma conta cadastrada ainda
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-px">
          {accounts.map((account) => (
            <div className={row} key={account.id}>
              <BankBadge bank={account.bank} hue={account.hue} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-semibold text-text">{account.name}</div>
                <div className="text-xs text-faint">{account.bank}</div>
              </div>
              <Money value={account.balance} size={13.5} weight={600} />
            </div>
          ))}
        </div>
      )}
      <Link
        className="mt-1.5 flex w-full cursor-pointer items-center justify-center gap-1.5 border-t border-border pt-2.5 pb-0.5 text-[13px] font-semibold text-accent-soft-text transition-colors hover:text-accent"
        href="/contas"
      >
        <Icon name="plus" size={15} sw={2} />
        Adicionar conta
      </Link>
    </section>
  );
}
