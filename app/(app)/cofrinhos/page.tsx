import type { Metadata } from "next";
import { CofrinhosView } from "@/components/views/CofrinhosView";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getCofrinhos } from "@/lib/cofrinhos";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Cofrinhos",
};

export default async function CofrinhosPage() {
  const user = await requireUser();
  const [data, accounts] = await Promise.all([getCofrinhos(user.id), getBankAccounts(user.id)]);
  return <CofrinhosView data={data} accounts={accounts.map((a) => ({ id: a.id, name: a.name, bank: a.bank }))} />;
}
