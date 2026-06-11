import type { Metadata } from "next";
import { MetasView } from "@/components/views/MetasView";

export const metadata: Metadata = {
  title: "Metas",
};

export default function MetasPage() {
  return <MetasView />;
}
