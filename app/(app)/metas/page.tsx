import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { MetasView } from "@/components/views/MetasView";
import { getGoalCofrinhoOptions, getGoals } from "@/lib/goals";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("goals");
  return { title: t("meta.title") };
}

export default async function MetasPage() {
  const user = await requireUser();
  const [data, cofrinhos] = await Promise.all([getGoals(user.id), getGoalCofrinhoOptions(user.id)]);
  return <MetasView data={data} cofrinhos={cofrinhos} />;
}
