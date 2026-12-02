import { redirect } from "next/navigation";

export default async function StatementImportPage({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const { account } = await searchParams;
  const query = new URLSearchParams({ importar: "1" });
  if (account) query.set("conta", account);
  redirect(`/extrato?${query}`);
}
