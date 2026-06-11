import Link from "next/link";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { accounts } from "@/lib/finance-data";

export function ContasCard() {
  return (
    <section className="mf-card" style={{ gridColumn: "span 4" }}>
      <CardLabel action="Ver todas" href="/contas">Contas</CardLabel>
      <div style={{ display: "flex", flexDirection: "column", gap: 1, flex: 1 }}>
        {accounts.map((account) => (
          <div className="mf-row" key={account.name}>
            <div className="mf-ini" style={{ width: 34, height: 34 }}>{account.initial}</div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{account.name}</div>
              <div style={{ fontSize: 12, color: "var(--faint)" }}>{account.bank}</div>
            </div>
            <Money value={account.balance} size={13.5} weight={600} />
          </div>
        ))}
      </div>
      <Link className="mf-add" href="/contas">
        <Icon name="plus" size={15} sw={2} />
        Adicionar conta
      </Link>
    </section>
  );
}
