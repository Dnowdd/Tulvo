import type { Metadata } from "next";
import { ContasView } from "@/components/views/ContasView";

export const metadata: Metadata = {
  title: "Contas",
};

export default function ContasPage() {
  return <ContasView />;
}
