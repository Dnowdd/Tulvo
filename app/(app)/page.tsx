import { CartoesCard } from "@/components/dashboard/CartoesCard";
import { ContasCard } from "@/components/dashboard/ContasCard";
import { DistribuicaoCard } from "@/components/dashboard/DistribuicaoCard";
import { ExtratoCard } from "@/components/dashboard/ExtratoCard";
import { InvestimentosCard } from "@/components/dashboard/InvestimentosCard";
import { MetasCard } from "@/components/dashboard/MetasCard";
import { PatrimonioCard } from "@/components/dashboard/PatrimonioCard";
import { ResumoMesCard } from "@/components/dashboard/ResumoMesCard";

export default function DashboardPage() {
  return (
    <div className="grid grid-cols-12 content-start gap-(--gap) px-7.5 pt-2 pb-7.5 motion-safe:animate-fade">
      <PatrimonioCard />
      <ResumoMesCard />
      <ContasCard />
      <CartoesCard />
      <DistribuicaoCard />
      <InvestimentosCard />
      <MetasCard />
      <ExtratoCard />
    </div>
  );
}
