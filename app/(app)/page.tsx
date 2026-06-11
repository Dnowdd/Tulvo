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
    <div className="mf-grid mf-fade">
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
