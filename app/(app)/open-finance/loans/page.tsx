import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PluggyLoans } from "@/components/dividas/PluggyLoans";
import { loadPluggyLoans } from "@/lib/actions/pluggy-loans";
import { getDebts } from "@/lib/debts";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pluggyLoans"))("title") };
}

export default async function PluggyLoansPage() {
  const user = await requireUser();
  const [result, debts] = await Promise.all([loadPluggyLoans(), getDebts(user.id)]);
  return <PluggyLoans result={result} debts={[...debts.pending, ...debts.settled]} />;
}
