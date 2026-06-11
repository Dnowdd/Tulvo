import type { Metadata } from "next";
import { ExtratoView } from "@/components/views/ExtratoView";

export const metadata: Metadata = {
  title: "Extrato",
};

export default function ExtratoPage() {
  return <ExtratoView />;
}
