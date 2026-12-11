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

function todayLabel() {
  const label = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export default async function DashboardPage() {
  const user = await requireUser();
  const data = await getDashboard(user.id);

  return (
    <div className="grid grid-cols-12 content-start gap-(--gap) p-4 motion-safe:animate-fade md:p-6 lg:p-7.5">
      <header className="col-span-12 px-0.5 pt-1">
        <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] text-text">
          Olá, {user.name.trim().split(/\s+/)[0]}
        </h1>
        <p className="mt-1 text-sm text-muted">{todayLabel()}</p>
      </header>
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
