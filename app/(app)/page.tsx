import { CartoesCard } from "@/components/dashboard/CartoesCard";
import { ContasCard } from "@/components/dashboard/ContasCard";
import { DistribuicaoCard } from "@/components/dashboard/DistribuicaoCard";
import { DividasCard } from "@/components/dashboard/DividasCard";
import { ExtratoCard } from "@/components/dashboard/ExtratoCard";
import { InvestimentosCard } from "@/components/dashboard/InvestimentosCard";
import { OnboardingCard } from "@/components/dashboard/OnboardingCard";
import { MetasCard } from "@/components/dashboard/MetasCard";
import { PatrimonioCard } from "@/components/dashboard/PatrimonioCard";
import { ResumoMesCard } from "@/components/dashboard/ResumoMesCard";
import { getDashboard } from "@/lib/dashboard";
import { requireUser } from "@/lib/session";

export default async function DashboardPage() {
  const user = await requireUser();
  const data = await getDashboard(user.id);

  return (
    <div className="grid grid-cols-12 content-start gap-(--gap) p-7.5 motion-safe:animate-fade">
      <OnboardingCard
        name={user.name}
        hasAccount={data.accounts.length > 0}
        hasTransaction={data.recent.length > 0}
        hasCard={data.cards.length > 0}
        hasGoal={data.goals.goals.length > 0 || data.cofrinhos.cofrinhos.length > 0}
      />
      <PatrimonioCard netWorth={data.netWorth} history={data.history} />
      <ResumoMesCard month={data.month} />
      <ContasCard accounts={data.accounts} />
      <CartoesCard cards={data.cards} />
      <DistribuicaoCard categories={data.categories} />
      <InvestimentosCard portfolio={data.portfolio} />
      <MetasCard goals={data.goals} cofrinhos={data.cofrinhos} />
      <DividasCard debts={data.debts} />
      <ExtratoCard recent={data.recent} />
    </div>
  );
}
