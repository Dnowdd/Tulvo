"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { resolveLocale } from "@/i18n/request";
import { isDemoEmail } from "@/lib/demo-config";
import { prisma } from "@/lib/prisma";
import { pushConfigured, sendPushToUser } from "@/lib/push";
import { requireUser } from "@/lib/session";
import { getTranslations } from "next-intl/server";

type Result = { ok: true } | { ok: false; error: "demo" | "invalid" | "unavailable" | "failed" };

const preferencesSchema = z.object({
  emailEnabled: z.boolean(),
  kindBills: z.boolean(),
  kindBudgets: z.boolean(),
  kindGoals: z.boolean(),
  digestHour: z.number().int().min(0).max(23),
});

const subscriptionSchema = z.object({
  endpoint: z.url().max(2048).startsWith("https://"),
  p256dh: z.string().min(1).max(256),
  auth: z.string().min(1).max(256),
});

async function guard() {
  const user = await requireUser();
  return isDemoEmail(user.email) ? null : user;
}

export async function saveReminderPreferences(input: z.input<typeof preferencesSchema>): Promise<Result> {
  const user = await guard();
  if (!user) return { ok: false, error: "demo" };
  const parsed = preferencesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const data = { ...parsed.data, locale: await resolveLocale() };
  await prisma.notificationPreference.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...data },
    update: data,
  });
  revalidatePath("/conta");
  return { ok: true };
}

export async function subscribePush(input: z.input<typeof subscriptionSchema>): Promise<Result> {
  const user = await guard();
  if (!user) return { ok: false, error: "demo" };
  if (!pushConfigured()) return { ok: false, error: "unavailable" };
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const userAgent = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
  const locale = await resolveLocale();
  await prisma.$transaction([
    prisma.pushSubscription.upsert({
      where: { endpoint: parsed.data.endpoint },
      create: { userId: user.id, userAgent, ...parsed.data },
      update: { userId: user.id, userAgent, p256dh: parsed.data.p256dh, auth: parsed.data.auth },
    }),
    prisma.notificationPreference.upsert({
      where: { userId: user.id },
      create: { userId: user.id, pushEnabled: true, locale },
      update: { pushEnabled: true, locale },
    }),
  ]);
  revalidatePath("/conta");
  return { ok: true };
}

export async function unsubscribePush(endpoint: string): Promise<Result> {
  const user = await guard();
  if (!user) return { ok: false, error: "demo" };
  if (typeof endpoint !== "string") return { ok: false, error: "invalid" };
  await prisma.pushSubscription.deleteMany({ where: { userId: user.id, endpoint } });
  const remaining = await prisma.pushSubscription.count({ where: { userId: user.id } });
  if (remaining === 0)
    await prisma.notificationPreference.updateMany({ where: { userId: user.id }, data: { pushEnabled: false } });
  revalidatePath("/conta");
  return { ok: true };
}

export async function sendTestPush(): Promise<Result> {
  const user = await guard();
  if (!user) return { ok: false, error: "demo" };
  if (!pushConfigured()) return { ok: false, error: "unavailable" };
  const t = await getTranslations("reminders.push");
  const result = await sendPushToUser(user.id, {
    title: t("testTitle"),
    body: t("testBody"),
    url: "/conta",
    tag: "test",
  });
  revalidatePath("/conta");
  return result.delivered > 0 ? { ok: true } : { ok: false, error: "failed" };
}
