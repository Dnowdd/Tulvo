import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PluggyInvoiceReconciliation } from "@/components/pluggy/PluggyInvoiceReconciliation";
import { loadPluggyInvoiceReconciliation } from "@/lib/actions/pluggy-invoices";
import { requireUser } from "@/lib/session";

type SearchParams = { card?: string | string[]; bill?: string | string[] };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pluggyInvoices");
  return { title: t("title") };
}

export default async function PluggyInvoicePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser();
  const query = await searchParams;
  const cardId = typeof query.card === "string" && /^[\w-]{1,100}$/.test(query.card) ? query.card : "";
  const billId =
    typeof query.bill === "string" && query.bill.trim() && query.bill.length <= 100 ? query.bill : undefined;
  const result = await loadPluggyInvoiceReconciliation({ cardId, billId });

  return <PluggyInvoiceReconciliation result={result} cardId={cardId} />;
}
