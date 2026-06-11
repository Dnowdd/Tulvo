import type { Metadata } from "next";
import { RelatoriosView } from "@/components/views/RelatoriosView";

export const metadata: Metadata = {
  title: "Relatórios",
};

export default function RelatoriosPage() {
  return <RelatoriosView />;
}
