import { AddBtn } from "@/components/ui/AddBtn";
import { Bar } from "@/components/ui/Bar";
import { BoxIcon } from "@/components/ui/BoxIcon";
import { Icon } from "@/components/ui/Icon";
import { Money } from "@/components/ui/Money";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stat } from "@/components/ui/Stat";
import { hueColor, hueSoft } from "@/lib/colors";
import { fmt0 } from "@/lib/format";
import { cofrinhos } from "@/lib/finance-data";
import { btn, btnAccent, card, num, page, statGrid, tag } from "@/lib/ui";

export function CofrinhosView() {
  const total = cofrinhos.reduce((s, c) => s + c.balance, 0);
  const monthlyYield = total * (0.1075 / 12);
  return (
    <div className={page}>
      <PageHeader title="Cofrinhos" sub="Reservas separadas, rendendo automaticamente">
        <AddBtn>Novo cofrinho</AddBtn>
      </PageHeader>

      <div className={statGrid}>
        <Stat label="Total reservado" span={4}>
          <Money value={total} size={25} weight={700} display dimOpacity={0.45} />
        </Stat>
        <Stat label="Rendimento estimado" span={4} foot="Projeção para este mês">
          <Money value={monthlyYield} size={25} weight={700} display dimOpacity={0.45} color="var(--pos)" />
        </Stat>
        <Stat label="Cofrinhos ativos" span={4} foot="Todos rendendo 100% do CDI">
          <span className={`${num} text-[25px] font-bold text-text`}>{cofrinhos.length}</span>
        </Stat>
      </div>

      <div className={statGrid}>
        {cofrinhos.map((cofrinho) => {
          const pct = cofrinho.target ? (cofrinho.balance / cofrinho.target) * 100 : null;
          return (
            <section className={`${card} col-span-6`} key={cofrinho.name}>
              <div className="flex items-center gap-3.25">
                <div
                  className="flex size-11 shrink-0 items-center justify-center rounded-[13px]"
                  style={{ background: hueSoft(cofrinho.hue), color: hueColor(cofrinho.hue) }}
                >
                  <BoxIcon name={cofrinho.icon} size={21} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[15.5px] font-bold text-text">{cofrinho.name}</div>
                  <div className="text-[12.5px] text-muted">{cofrinho.rule}</div>
                </div>
                <span className={`${tag} bg-pos-soft text-pos`}>{cofrinho.yield}</span>
              </div>

              <div className="mt-4.5 mb-2.5 flex items-baseline gap-2">
                <Money value={cofrinho.balance} size={24} weight={700} display dimOpacity={0.45} />
                {cofrinho.target && <span className={`${num} text-[13px] text-faint`}>de {fmt0(cofrinho.target)}</span>}
              </div>
              {pct != null ? (
                <Bar pct={pct} color={hueColor(cofrinho.hue)} height={7} />
              ) : (
                <div className="text-[12.5px] text-faint">Sem meta definida · guarda automaticamente</div>
              )}

              <div className="mt-4 flex gap-2.25">
                <button className={`${btnAccent} flex-1 justify-center`}>
                  <Icon name="plus" size={15} sw={2.1} />
                  Guardar
                </button>
                <button className={`${btn} flex-1 justify-center`}>
                  <Icon name="arrow" size={15} />
                  Resgatar
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
