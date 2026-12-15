import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PluggyInvestmentPositions } from "@/components/investimentos/PluggyInvestmentPositions";
import { loadPluggyInvestmentLinks } from "@/lib/actions/pluggy-investment-links";
import { getPortfolio } from "@/lib/investments";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pluggyPositions"))("title") };
}

export default async function PluggyPositionsPage() {
  const user = await requireUser();
  const [result, portfolio] = await Promise.all([loadPluggyInvestmentLinks(), getPortfolio(user.id)]);
  return <PluggyInvestmentPositions result={result} holdings={portfolio.holdings} />;
}
