import type { Metadata } from "next";
import { CalculadorasView } from "@/components/views/CalculadorasView";

export const metadata: Metadata = {
  title: "Calculadoras",
};

export default function CalculadorasPage() {
  return <CalculadorasView />;
}
