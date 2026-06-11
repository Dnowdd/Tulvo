import type { Metadata } from "next";
import { CofrinhosView } from "@/components/views/CofrinhosView";

export const metadata: Metadata = {
  title: "Cofrinhos",
};

export default function CofrinhosPage() {
  return <CofrinhosView />;
}
