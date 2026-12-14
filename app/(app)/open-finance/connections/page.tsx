import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PluggyConnections } from "@/components/pluggy/PluggyConnections";
import { loadPluggyConnections } from "@/lib/actions/pluggy-connections";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pluggyConnections");
  return { title: t("title") };
}

export default async function PluggyConnectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  await requireUser();
  const [query, result] = await Promise.all([searchParams, loadPluggyConnections()]);
  const from = query.from === "cards" || query.from === "settings" ? query.from : "accounts";
  return <PluggyConnections initial={result} from={from} />;
}
