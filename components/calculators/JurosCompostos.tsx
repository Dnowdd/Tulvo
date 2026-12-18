"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { NumberField } from "@/components/calculators/NumberField";
import { ResultStat } from "@/components/calculators/ResultStat";
import { SimulationBar } from "@/components/calculators/SimulationBar";
import { CardLabel } from "@/components/ui/CardLabel";
import type { SavedSimulationDTO } from "@/lib/simulations";
import { smoothPath } from "@/lib/svg";
import { card, statGrid } from "@/lib/ui";

export function JurosCompostos({ saved }: { saved: SavedSimulationDTO[] }) {
  const t = useTranslations("calculators.juros");
  const [inicial, setInicial] = useState(5000);
  const [mensal, setMensal] = useState(800);
  const [taxa, setTaxa] = useState(10.75);
  const [anos, setAnos] = useState(10);

  const mr = Math.pow(1 + taxa / 100, 1 / 12) - 1;
  const series: number[] = [];
  for (let y = 0; y <= anos; y++) {
    const n = y * 12;
    const fv = inicial * Math.pow(1 + mr, n) + (mr > 0 ? mensal * ((Math.pow(1 + mr, n) - 1) / mr) : mensal * n);
    series.push(fv);
  }
  const investedSeries = series.map((_, y) => inicial + mensal * y * 12);
  const total = series[series.length - 1];
  const invested = inicial + mensal * anos * 12;
  const juros = total - invested;

  const W = 560;
  const H = 180;
  const pad = 6;
  const max = Math.max(...series);
  const range = max || 1;
  const X = (i: number) => pad + (i / anos) * (W - 2 * pad);
  const Y = (v: number) => H - pad - (v / range) * (H - 2 * pad);
  const tot = smoothPath(series.map((v, i) => [X(i), Y(v)]));
  const inv = smoothPath(investedSeries.map((v, i) => [X(i), Y(v)]));
  const area = `${tot} L ${X(anos)} ${H} L ${X(0)} ${H} Z`;

  return (
    <div className={statGrid}>
      <section className={`${card} col-span-5`}>
        <CardLabel>{t("params")}</CardLabel>
        <div className="flex flex-col gap-5">
          <NumberField
            label={t("fields.initial")}
            value={inicial}
            onChange={setInicial}
            min={0}
            max={200000}
            step={500}
            prefix="R$ "
          />
          <NumberField
            label={t("fields.monthly")}
            value={mensal}
            onChange={setMensal}
            min={0}
            max={10000}
            step={50}
            prefix="R$ "
          />
          <NumberField
            label={t("fields.rate")}
            value={taxa}
            onChange={setTaxa}
            min={0}
            max={30}
            step={0.25}
            suffix=" %"
          />
          <NumberField
            label={t("fields.period")}
            value={anos}
            onChange={setAnos}
            min={1}
            max={40}
            step={1}
            suffix={t("yearsSuffix")}
          />
        </div>
        <SimulationBar
          kind="juros"
          params={{ inicial, mensal, taxa, anos }}
          saved={saved}
          onLoad={(p) => {
            if (p.inicial != null) setInicial(p.inicial);
            if (p.mensal != null) setMensal(p.mensal);
            if (p.taxa != null) setTaxa(p.taxa);
            if (p.anos != null) setAnos(p.anos);
          }}
        />
      </section>

      <section className={`${card} col-span-7`}>
        <CardLabel>{t("result.title")}</CardLabel>
        <div className="mb-4.5">
          <ResultStat
            label={t("result.accumulated", { years: anos })}
            value={total}
            big
            color="var(--accent-soft-text)"
          />
        </div>
        <div className="relative mb-4">
          <svg
            width="100%"
            height={H}
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className="block overflow-visible"
          >
            <defs>
              <linearGradient id="jc-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent-fg)" stopOpacity="0.2" />
                <stop offset="100%" stopColor="var(--accent-fg)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <motion.path
              d={area}
              fill="url(#jc-grad)"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.6, delay: 0.3 }}
            />
            <path
              d={inv}
              fill="none"
              stroke="var(--faint)"
              strokeWidth="2"
              strokeDasharray="5 5"
              vectorEffect="non-scaling-stroke"
            />
            <motion.path
              d={tot}
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
              fill="none"
              stroke="var(--accent-fg)"
              strokeWidth="2.5"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <div className="mt-3 flex gap-4.5">
            <span className="inline-flex items-center gap-1.75 text-[12.5px] text-muted">
              <span className="h-0.75 w-3.5 rounded-sm bg-accent-fg" />
              {t("result.withInterest")}
            </span>
            <span className="inline-flex items-center gap-1.75 text-[12.5px] text-muted">
              <span className="h-0 w-3.5 border-t-2 border-dashed border-faint" />
              {t("result.contributionsOnly")}
            </span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 border-t border-border pt-4">
          <ResultStat label={t("result.invested")} value={invested} color="var(--text)" />
          <ResultStat label={t("result.earned")} value={juros} color="var(--pos)" />
        </div>
      </section>
    </div>
  );
}
