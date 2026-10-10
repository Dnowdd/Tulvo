import Link from "next/link";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { bankInitials, type BankAccountDTO } from "@/lib/account-types";
import { card, row } from "@/lib/ui";

interface ContasCardProps {
  accounts: BankAccountDTO[];
}

export function ContasCard({ accounts }: ContasCardProps) {
  return (
    <section className={`${card} col-span-4`}>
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
              <div className="flex size-8.5 flex-none items-center justify-center rounded-[9px] bg-accent-soft text-[11.5px] font-bold tracking-[0.02em] text-accent-soft-text">
                {bankInitials(account.bank)}
              </div>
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
