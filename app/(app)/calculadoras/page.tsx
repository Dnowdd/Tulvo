import type { Metadata } from "next";
import { CalculadorasView } from "@/components/views/CalculadorasView";
import { getEmergencyReserve } from "@/lib/cofrinhos";
import { getSimulations } from "@/lib/simulations";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Calculadoras",
};

export default async function CalculadorasPage() {
  const user = await requireUser();
  const [emergencyReserve, simulations] = await Promise.all([getEmergencyReserve(user.id), getSimulations(user.id)]);
  return <CalculadorasView emergencyReserve={emergencyReserve} simulations={simulations} />;
}
