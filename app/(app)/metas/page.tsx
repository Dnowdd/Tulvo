import type { Metadata } from "next";
import { MetasView } from "@/components/views/MetasView";
import { getCofrinhoOptions } from "@/lib/cofrinhos";
import { getGoals } from "@/lib/goals";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Metas",
};

export default async function MetasPage() {
  const user = await requireUser();
  const [data, cofrinhos] = await Promise.all([getGoals(user.id), getCofrinhoOptions(user.id)]);
  return <MetasView data={data} cofrinhos={cofrinhos} />;
}
