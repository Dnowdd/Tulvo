import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { RecapView } from "@/components/views/RecapView";
import { getRecap } from "@/lib/recap";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("recap");
  return { title: t("meta.title") };
}

export default async function RetrospectivaPage({
  searchParams,
}: {
  searchParams: Promise<{ ano?: string; de?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const data = await getRecap(user.id, params.ano);
  return <RecapView data={data} from={params.de} />;
}
