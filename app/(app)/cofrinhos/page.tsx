import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CofrinhosView } from "@/components/views/CofrinhosView";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getCofrinhos } from "@/lib/cofrinhos";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cofrinhos");
  return { title: t("meta.title") };
}

export default async function CofrinhosPage() {
  const user = await requireUser();
  const [data, accounts] = await Promise.all([getCofrinhos(user.id), getBankAccounts(user.id)]);
  return <CofrinhosView data={data} accounts={accounts.map((a) => ({ id: a.id, name: a.name, bank: a.bank }))} />;
}
