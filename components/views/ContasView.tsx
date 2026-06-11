import Link from "next/link";
import { Sparkline } from "@/components/charts/Sparkline";
import { AddBtn } from "@/components/ui/AddBtn";
import { Delta } from "@/components/ui/Delta";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { hueColor, hueSoft } from "@/lib/colors";
import { accounts } from "@/lib/finance-data";
import { btn, card, emptyIc, iconBtn, link, num, page, statGrid } from "@/lib/ui";

export function ContasView() {
  const total = accounts.reduce((s, a) => s + a.balance, 0);
  const reserva = accounts.filter((a) => /Poupan/.test(a.type)).reduce((s, a) => s + a.balance, 0);
  return (
    <div className={page}>
      <PageHeader title="Contas" sub={`${accounts.length} contas conectadas · sincronizadas hoje`}>
        <button className={btn}>
          <Icon name="trend" size={16} />
          Sincronizar
        </button>
        <AddBtn>Adicionar conta</AddBtn>
      </PageHeader>

      <div className={statGrid}>
        <Stat label="Saldo total" span={4}>
          <Money value={total} size={27} weight={700} display dimOpacity={0.45} />
        </Stat>
        <Stat label="Em reserva / poupança" span={4} foot="Rendendo 100% do CDI">
          <Money value={reserva} size={27} weight={700} display dimOpacity={0.45} />
        </Stat>
        <Stat label="Variação 30 dias" span={4} foot="Entradas − saídas no período">
          <Money value={6460} size={27} weight={700} display dimOpacity={0.45} color="var(--pos)" />
          <Delta pct={2.4} />
        </Stat>
      </div>

      <div className={statGrid}>
        {accounts.map((account) => (
          <section className={`${card} col-span-6`} key={account.name}>
            <div className="flex items-center gap-3.25">
              <div
                className="flex size-10.5 shrink-0 items-center justify-center rounded-xl text-sm font-bold"
                style={{ background: hueSoft(account.hue), color: hueColor(account.hue) }}
              >
                {account.initial}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[15.5px] font-bold text-text">{account.name}</div>
                <div className="text-[12.5px] text-muted">{account.bank} · {account.type}</div>
              </div>
              <button className={`${iconBtn} size-8.5`}>
                <Icon name="chevron" size={15} />
              </button>
            </div>

            <div className="mt-5 mb-1.5 flex items-end justify-between gap-3">
              <div>
                <div className="mb-1 text-[11.5px] font-semibold tracking-[0.03em] text-faint uppercase">Saldo disponível</div>
                <Money value={account.balance} size={26} weight={700} display dimOpacity={0.45} />
              </div>
              <div className="pb-1">
                <Sparkline data={account.spark} width={120} height={40} color={hueColor(account.hue)} fill />
              </div>
            </div>

            <div className="mt-3.5 flex items-center justify-between border-t border-border pt-3.5">
              <span className={`${num} text-[13px] tracking-[0.08em] text-faint`}>{account.number}</span>
              <span className="flex gap-2">
                <Link className={link} href="/extrato">Extrato</Link>
                <button className={link}>Transferir</button>
              </span>
            </div>
          </section>
        ))}

        <button className="col-span-6 flex min-h-[150px] cursor-pointer flex-col items-center justify-center gap-3 rounded-card border-[1.5px] border-dashed border-border-strong bg-transparent p-(--pad) text-muted">
          <div className={emptyIc}>
            <Icon name="plus" size={22} sw={2} />
          </div>
          <span className="text-[14.5px] font-semibold text-text">Conectar nova conta</span>
          <span className="text-[12.5px] text-faint">Open Finance · mais de 40 bancos</span>
        </button>
      </div>
    </div>
  );
}
