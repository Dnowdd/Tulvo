import type { Metadata } from "next";
import { InvestimentosView } from "@/components/views/InvestimentosView";

export const metadata: Metadata = {
  title: "Investimentos",
};

export default function InvestimentosPage() {
  return <InvestimentosView />;
}
