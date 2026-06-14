import Link from "next/link";
import { CardLabel } from "@/components/ui/CardLabel";
import { Icon } from "@/components/ui/Icon";
import { card, emptyIc } from "@/lib/ui";

export function InvestimentosCard() {
  return (
    <section className={`${card} col-span-5`}>
      <CardLabel action="Carteira" href="/investimentos">Investimentos</CardLabel>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
        <div className={emptyIc}>
          <Icon name="trend" size={26} sw={1.8} />
        </div>
        <span className="text-[14.5px] font-semibold text-text">Carteira em breve</span>
        <Link className="text-[12.5px] font-semibold text-accent-soft-text hover:underline" href="/investimentos">
          Ver investimentos
        </Link>
      </div>
    </section>
  );
}
