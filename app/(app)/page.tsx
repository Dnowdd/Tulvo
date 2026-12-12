import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CartoesCard } from "@/components/dashboard/CartoesCard";
import { ContasCard } from "@/components/dashboard/ContasCard";
import { DistribuicaoCard } from "@/components/dashboard/DistribuicaoCard";
import { DividasCard } from "@/components/dashboard/DividasCard";
import { ExtratoCard } from "@/components/dashboard/ExtratoCard";
import { InvestimentosCard } from "@/components/dashboard/InvestimentosCard";
import { MetasCard } from "@/components/dashboard/MetasCard";
import { OnboardingCard } from "@/components/dashboard/OnboardingCard";
import { PatrimonioCard } from "@/components/dashboard/PatrimonioCard";
import { ResumoMesCard } from "@/components/dashboard/ResumoMesCard";
import { Reveal, Stagger, StaggerItem } from "@/components/motion/Reveal";
import { Icon } from "@/components/ui/Icon";
import { listPluggyLinks } from "@/lib/actions/pluggy-links";
import { getDashboard } from "@/lib/dashboard";
import { getPluggyStatus } from "@/lib/pluggy/status";
import { requireUser } from "@/lib/session";
import { btn } from "@/lib/ui";

function todayLabel(locale: string) {
  const label = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export default async function DashboardPage() {
  const user = await requireUser();
  const locale = await getLocale();
  const t = await getTranslations("dashboard.header");
  const [data, status, pluggyText] = await Promise.all([
    getDashboard(user.id, locale),
    getPluggyStatus(user),
    getTranslations("pluggy.links"),
  ]);
  const linkResult = status.enabled ? await listPluggyLinks() : null;
  const pending = linkResult?.ok ? linkResult.data.filter((link) => link.pendingReview) : [];
  const pendingBank = pending.find((link) => link.bankAccountId);
  const pendingCard = pending.some((link) => link.creditCardId);

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 pt-4 pb-6 md:px-6 md:pt-5 lg:px-8">
      <Reveal className="mb-5 flex flex-wrap items-end justify-between gap-3 px-0.5">
        <div>
          <p className="text-[13px] text-muted">{todayLabel(locale)}</p>
          <h1 className="mt-0.5 font-display text-[30px] leading-tight font-semibold text-text md:text-[36px]">
            {t("greeting", { name: user.name.trim().split(/\s+/)[0] })}
          </h1>
        </div>
        <Link className={btn} href="/extrato?importar=1">
          <Icon name="arrow-down" size={15} sw={2} />
          {t("importStatement")}
        </Link>
      </Reveal>
      {pending.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2 rounded-card border border-border bg-surface p-3">
          {pendingBank && (
            <Link
              className={btn}
              href={{
                pathname: "/extrato",
                query: {
                  conta: pendingBank.bankAccountId,
                  importar: "1",
                  pluggyReview: pendingBank.id,
                },
              }}
            >
              <Icon name="plug" size={15} />
              {pluggyText("dashboardBankReview")}
            </Link>
          )}
          {pendingCard && (
            <Link className={btn} href="/cartoes">
              <Icon name="card" size={15} />
              {pluggyText("dashboardCardReview")}
            </Link>
          )}
        </div>
      )}
      <Stagger className="grid grid-cols-12 gap-(--gap)" gap={0.05} delay={0.05}>
        <OnboardingCard
          name={user.name}
          hasAccount={data.accounts.length > 0}
          hasTransaction={data.recent.length > 0}
          hasCard={data.cards.length > 0}
          hasGoal={data.goals.goals.length > 0 || data.cofrinhos.cofrinhos.length > 0}
        />
        <StaggerItem className="col-span-12 lg:col-span-8">
          <PatrimonioCard netWorth={data.netWorth} history={data.history} />
        </StaggerItem>
        <StaggerItem className="col-span-12 md:col-span-6 lg:col-span-4">
          <ResumoMesCard month={data.month} />
        </StaggerItem>
        <StaggerItem className="col-span-12 md:col-span-6 xl:col-span-4">
          <ContasCard accounts={data.accounts} />
        </StaggerItem>
        <StaggerItem className="col-span-12 md:col-span-6 xl:col-span-4">
          <CartoesCard cards={data.cards} />
        </StaggerItem>
        <StaggerItem className="col-span-12 md:col-span-6 xl:col-span-4">
          <DistribuicaoCard categories={data.categories} />
        </StaggerItem>
        <StaggerItem className="col-span-12 lg:col-span-7">
          <ExtratoCard recent={data.recent} />
        </StaggerItem>
        <StaggerItem className="col-span-12 lg:col-span-5">
          <InvestimentosCard portfolio={data.portfolio} />
        </StaggerItem>
        <StaggerItem className="col-span-12 lg:col-span-7">
          <MetasCard goals={data.goals} cofrinhos={data.cofrinhos} />
        </StaggerItem>
        <StaggerItem className="col-span-12 lg:col-span-5">
          <DividasCard debts={data.debts} />
        </StaggerItem>
      </Stagger>
    </div>
  );
}
