import type { Metadata } from "next";
import { CartoesView } from "@/components/views/CartoesView";

export const metadata: Metadata = {
  title: "Cartões",
};

export default function CartoesPage() {
  return <CartoesView />;
}
