import type { Metadata } from "next";
import { MetasView } from "@/components/views/MetasView";
import { getGoals } from "@/lib/goals";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Metas",
};

export default async function MetasPage() {
  const user = await requireUser();
  const data = await getGoals(user.id);
  return <MetasView data={data} />;
}
