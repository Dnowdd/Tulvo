import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ContaView } from "@/components/views/ContaView";
import { getAiStatus } from "@/lib/ai/client";
import { isDemoEmail } from "@/lib/demo-config";
import { vapidPublicKey } from "@/lib/push";
import { withDefaults } from "@/lib/reminders-core";
import { listOwnMerchants } from "@/lib/merchants/data";
import { getPluggyStatus } from "@/lib/pluggy/status";
import { prisma } from "@/lib/prisma";
import { googleAuthEnabled } from "@/lib/social-auth";
import { requireSession } from "@/lib/session";
import { listActiveSessions } from "@/lib/sessions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("account.meta");
  return { title: t("title") };
}

export default async function ContaPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ user, session }, { error }] = await Promise.all([requireSession(), searchParams]);
  const [ai, pluggy, merchants, credential, google, passkeys, sessions, preference, pushDevices] = await Promise.all([
    getAiStatus(user),
    getPluggyStatus(user),
    listOwnMerchants(user.id),
    prisma.account.findFirst({
      where: { userId: user.id, providerId: "credential", password: { not: null } },
      select: { id: true },
    }),
    prisma.account.findFirst({ where: { userId: user.id, providerId: "google" }, select: { id: true } }),
    prisma.passkey.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, createdAt: true, backedUp: true },
    }),
    listActiveSessions(user.id, session.id),
    prisma.notificationPreference.findUnique({ where: { userId: user.id } }),
    prisma.pushSubscription.findMany({ where: { userId: user.id }, select: { endpoint: true } }),
  ]);
  const prefs = withDefaults(preference);
  return (
    <ContaView
      name={user.name}
      email={user.email}
      createdAt={new Date(user.createdAt).toISOString()}
      ai={ai}
      pluggy={pluggy}
      merchants={merchants}
      security={{
        hasPassword: Boolean(credential),
        twoFactorEnabled: Boolean(user.twoFactorEnabled),
        sessions,
        now: new Date().toISOString(),
        passkeys: passkeys.map((item) => ({ ...item, createdAt: item.createdAt?.toISOString() ?? null })),
        google: {
          enabled: googleAuthEnabled(),
          linked: Boolean(google),
          error: typeof error === "string" ? error : null,
        },
      }}
      notifications={{
        prefs: {
          emailEnabled: prefs.emailEnabled,
          kindBills: prefs.kindBills,
          kindBudgets: prefs.kindBudgets,
          kindGoals: prefs.kindGoals,
          digestHour: prefs.digestHour,
        },
        vapidPublicKey: vapidPublicKey(),
        pushEndpoints: pushDevices.map((device) => device.endpoint),
      }}
      demo={isDemoEmail(user.email)}
    />
  );
}
