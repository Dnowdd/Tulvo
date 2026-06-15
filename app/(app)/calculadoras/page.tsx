import type { Metadata } from "next";
import { CalculadorasView } from "@/components/views/CalculadorasView";
import { getEmergencyReserve } from "@/lib/cofrinhos";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Calculadoras",
};

export default async function CalculadorasPage() {
  const user = await requireUser();
  const emergencyReserve = await getEmergencyReserve(user.id);
  return <CalculadorasView emergencyReserve={emergencyReserve} />;
}
