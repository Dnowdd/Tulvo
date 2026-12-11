import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CalculadorasView } from "@/components/views/CalculadorasView";
import { getEmergencyReserve } from "@/lib/cofrinhos";
import { getSimulations } from "@/lib/simulations";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("calculators");
  return { title: t("meta.title") };
}

export default async function CalculadorasPage() {
  const user = await requireUser();
  const [emergencyReserve, simulations] = await Promise.all([getEmergencyReserve(user.id), getSimulations(user.id)]);
  return <CalculadorasView emergencyReserve={emergencyReserve} simulations={simulations} />;
}
