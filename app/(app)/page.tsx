import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CartoesCard } from "@/components/dashboard/CartoesCard";
import { ContasAPagarCard } from "@/components/dashboard/ContasAPagarCard";
import { ContasCard } from "@/components/dashboard/ContasCard";
import { DistribuicaoCard } from "@/components/dashboard/DistribuicaoCard";
import { DividasCard } from "@/components/dashboard/DividasCard";
import { ExtratoCard } from "@/components/dashboard/ExtratoCard";
import { InvestimentosCard } from "@/components/dashboard/InvestimentosCard";
import { MetasCard } from "@/components/dashboard/MetasCard";
import { OnboardingCard } from "@/components/dashboard/OnboardingCard";
import { OrcamentosCard } from "@/components/dashboard/OrcamentosCard";
import { PatrimonioCard } from "@/components/dashboard/PatrimonioCard";
import { MonthSummaryCard } from "@/components/dashboard/MonthSummaryCard";
import { ResumoMesCard } from "@/components/dashboard/ResumoMesCard";
import { RecapBanner } from "@/components/recap/RecapBanner";
import { Reveal, Stagger, StaggerItem } from "@/components/motion/Reveal";
import { Icon } from "@/components/ui/Icon";
import { loadPluggyReviewCenter } from "@/lib/actions/pluggy-review-center";
import { getAiStatus } from "@/lib/ai/client";
import { getMonthSummary } from "@/lib/ai/month-summary";
import { summaryMonthOptions } from "@/lib/ai/month-summary-math";
import { getUpcomingBills } from "@/lib/bills";
import { todayIso } from "@/lib/dates";
import { getBudgetHighlights } from "@/lib/budgets";
import { getDashboard } from "@/lib/dashboard";
import { getPluggyStatus } from "@/lib/pluggy/status";
import { hasRecap } from "@/lib/recap";
import { recapBannerYear } from "@/lib/recap-math";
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
  const bills = await getUpcomingBills(user.id);
  const summaryMonths = summaryMonthOptions(todayIso());
  const now = new Date();
  const recapYear = recapBannerYear(now);
  const [data, budgets, status, reviewText, ai, summary, recapReady] = await Promise.all([
    getDashboard(user.id, locale),
    getBudgetHighlights(user.id),
    getPluggyStatus(user),
    getTranslations("pluggyReview"),
    getAiStatus(user),
    getMonthSummary(user.id, summaryMonths[0], locale),
    recapYear != null ? hasRecap(user.id, recapYear) : false,
  ]);
  const review = status.enabled ? await loadPluggyReviewCenter().catch(() => null) : null;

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
      {recapYear != null && recapReady && <RecapBanner year={recapYear} current={recapYear === now.getUTCFullYear()} />}
      {!!review?.total && (
        <div className="mb-4 flex flex-wrap gap-2 rounded-card border border-border bg-surface p-3">
          <Link className={btn} href="/open-finance/review">
            <Icon name="check" size={15} />
            {reviewText("dashboard", { count: review.total })}
          </Link>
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
        <StaggerItem className="col-span-12">
          <MonthSummaryCard
            months={summaryMonths}
            initial={summary}
            status={{ available: ai.available, canEdit: ai.canEdit }}
          />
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
        <StaggerItem className="col-span-12 lg:col-span-6 xl:col-span-4">
          <ContasAPagarCard {...bills} />
        </StaggerItem>
        <StaggerItem className="col-span-12 xl:col-span-8">
          <OrcamentosCard budgets={budgets.budgets} total={budgets.total} />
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
