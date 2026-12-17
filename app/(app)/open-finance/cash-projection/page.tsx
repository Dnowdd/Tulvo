import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CashProjectionView } from "@/components/contas/CashProjectionView";
import { materializeRecurring } from "@/lib/bills";
import { getCashProjection } from "@/lib/cash-projection-data";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("cashProjection"))("title") };
}

export default async function CashProjectionPage({
  searchParams,
}: {
  searchParams: Promise<{ until?: string | string[] }>;
}) {
  const [user, query] = await Promise.all([requireUser(), searchParams]);
  await materializeRecurring(user.id);
  const projection = await getCashProjection(user.id, typeof query.until === "string" ? query.until : undefined);
  return <CashProjectionView data={projection} />;
}
