import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PluggyReviewCenter } from "@/components/pluggy/PluggyReviewCenter";
import { loadPluggyReviewCenter } from "@/lib/actions/pluggy-review-center";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pluggyReview");
  return { title: t("title") };
}

export default async function PluggyReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  await requireUser();
  const [query, data] = await Promise.all([searchParams, loadPluggyReviewCenter().catch(() => null)]);
  return <PluggyReviewCenter data={data} fromCards={query.from === "cards"} />;
}
