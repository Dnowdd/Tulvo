import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ContaView } from "@/components/views/ContaView";
import { getAiStatus } from "@/lib/ai/client";
import { isDemoEmail } from "@/lib/demo-config";
import { listOwnMerchants } from "@/lib/merchants/data";
import { getPluggyStatus } from "@/lib/pluggy/status";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("account.meta");
  return { title: t("title") };
}

export default async function ContaPage() {
  const user = await requireUser();
  const [ai, pluggy, merchants, credential] = await Promise.all([
    getAiStatus(user),
    getPluggyStatus(user),
    listOwnMerchants(user.id),
    prisma.account.findFirst({
      where: { userId: user.id, providerId: "credential", password: { not: null } },
      select: { id: true },
    }),
  ]);
  return (
    <ContaView
      name={user.name}
      email={user.email}
      createdAt={new Date(user.createdAt).toISOString()}
      ai={ai}
      pluggy={pluggy}
      merchants={merchants}
      security={{ hasPassword: Boolean(credential), twoFactorEnabled: Boolean(user.twoFactorEnabled) }}
      demo={isDemoEmail(user.email)}
    />
  );
}
