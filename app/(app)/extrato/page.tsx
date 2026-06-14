import type { Metadata } from "next";
import { ExtratoView } from "@/components/views/ExtratoView";
import { getCategories } from "@/lib/categories";
import { getBankAccounts } from "@/lib/bank-accounts";
import { requireUser } from "@/lib/session";
import { getStatement, type StatementFilters } from "@/lib/transactions";

export const metadata: Metadata = {
  title: "Extrato",
};

interface ExtratoSearchParams {
  q?: string;
  categoria?: string;
  conta?: string;
  tipo?: string;
}

export default async function ExtratoPage({
  searchParams,
}: {
  searchParams: Promise<ExtratoSearchParams>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const filters: StatementFilters = {
    q: params.q?.trim() || undefined,
    categoryId: params.categoria || undefined,
    accountId: params.conta || undefined,
    type: params.tipo === "entradas" || params.tipo === "saidas" ? params.tipo : undefined,
  };

  const [{ entries, stats }, categories, accounts] = await Promise.all([
    getStatement(user.id, filters),
    getCategories(user.id),
    getBankAccounts(user.id),
  ]);

  return (
    <ExtratoView
      entries={entries}
      stats={stats}
      categories={categories.map((c) => ({ id: c.id, name: c.name, hue: c.hue, kind: c.kind }))}
      accounts={accounts.map((a) => ({ id: a.id, name: a.name }))}
      filters={filters}
    />
  );
}
