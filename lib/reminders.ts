import "server-only";
import { getTranslations } from "next-intl/server";
import { isLocale, type Locale } from "@/i18n/config";
import { isDemoEmail } from "@/lib/demo-config";
import { appUrl, sendReminderDigestEmail } from "@/lib/email";
import { getNotifications } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { pushConfigured, sendPushToUser } from "@/lib/push";
import {
  channelsFor,
  filterByPreferences,
  filterUnsent,
  groupDigest,
  inDigestWindow,
  withDefaults,
  type ReminderChannel,
  type ReminderItem,
  type ReminderPreferences,
} from "@/lib/reminders-core";
import { signUnsubscribeToken, type UnsubscribeKind } from "@/lib/unsubscribe-token";

const BATCH_SIZE = 100;
const CONCURRENCY = 5;

export interface ReminderRunSummary {
  users: number;
  emails: number;
  pushes: number;
  failures: number;
  complete: boolean;
}

export function unsubscribeSecret() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET não configurada.");
  return secret;
}

function localeOf(value: string): Locale {
  return isLocale(value) ? value : "pt-BR";
}

async function claim(userId: string, channel: ReminderChannel, items: ReminderItem[]) {
  const claimed: ReminderItem[] = [];
  for (const item of items) {
    try {
      await prisma.notificationDelivery.create({ data: { userId, key: item.key, channel } });
      claimed.push(item);
    } catch (error) {
      if ((error as { code?: string }).code !== "P2002") throw error;
    }
  }
  return claimed;
}

async function release(userId: string, channel: ReminderChannel, items: ReminderItem[]) {
  await prisma.notificationDelivery.deleteMany({
    where: { userId, channel, key: { in: items.map((item) => item.key) } },
  });
}

async function deliverEmail(
  user: { id: string; name: string; email: string },
  prefs: ReminderPreferences,
  items: ReminderItem[],
) {
  const locale = localeOf(prefs.locale);
  const t = await getTranslations({ locale, namespace: "reminders.email" });
  const count = items.length;
  const secret = unsubscribeSecret();
  const unsubscribeUrl = (kind: UnsubscribeKind) =>
    `${appUrl()}/api/lembretes/cancelar?token=${signUnsubscribeToken({ userId: user.id, kind }, secret)}`;
  const ok = await sendReminderDigestEmail(user, {
    subject: t("subject", { count }),
    locale,
    preview: t("preview", { count }),
    eyebrow: t("eyebrow"),
    title: t("title", { count }),
    greeting: t("greeting", { name: user.name.trim().split(/\s+/)[0] }),
    cta: t("cta"),
    footnote: t("footnote"),
    preferencesLabel: t("preferences"),
    unsubscribeLabel: t("unsubscribe"),
    unsubscribeUrl: unsubscribeUrl("digest"),
    groups: groupDigest(items).map((group) => ({
      label: t(`groups.${group.kind}`),
      unsubscribeLabel: t("unsubscribeKind", { group: t(`groups.${group.kind}`) }),
      unsubscribeUrl: unsubscribeUrl(group.kind),
      items: group.items.map(({ title, sub, href }) => ({ title, sub, href })),
    })),
    idempotencyKey: `reminder-digest/${user.id}/${items
      .map((item) => item.key)
      .sort()
      .join("|")}`.slice(0, 256),
  });
  return ok;
}

async function deliverPush(userId: string, prefs: ReminderPreferences, items: ReminderItem[]) {
  const t = await getTranslations({ locale: localeOf(prefs.locale), namespace: "reminders.push" });
  const [first] = items;
  const payload =
    items.length === 1
      ? { title: first.title, body: first.sub, url: first.href, tag: first.key }
      : {
          title: t("manyTitle", { count: items.length }),
          body: items.map((item) => item.title).join("\n"),
          url: "/",
          tag: "digest",
        };
  const result = await sendPushToUser(userId, payload);
  return result.delivered > 0;
}

async function processUser(
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    notificationPreference: ReminderPreferences | null;
    _count: { pushSubscriptions: number };
  },
  now: Date,
  pushOn: boolean,
) {
  const counts = { emails: 0, pushes: 0, failures: 0 };
  if (isDemoEmail(user.email)) return counts;
  const prefs = withDefaults(user.notificationPreference);
  if (!inDigestWindow(now, prefs.digestHour)) return counts;
  const channels = channelsFor(prefs, {
    canEmail: user.emailVerified,
    hasPushDevice: pushOn && user._count.pushSubscriptions > 0,
  });
  if (!channels.length) return counts;

  const items: ReminderItem[] = filterByPreferences(await getNotifications(user.id, localeOf(prefs.locale)), prefs);
  if (!items.length) return counts;

  const delivered = await prisma.notificationDelivery.findMany({
    where: { userId: user.id, channel: { in: channels }, key: { in: items.map((item) => item.key) } },
    select: { key: true, channel: true },
  });

  for (const channel of channels) {
    const unsent = filterUnsent(
      items,
      delivered.filter((row) => row.channel === channel).map((row) => row.key),
    );
    if (!unsent.length) continue;
    const claimed = await claim(user.id, channel, unsent);
    if (!claimed.length) continue;
    try {
      const ok =
        channel === "EMAIL" ? await deliverEmail(user, prefs, claimed) : await deliverPush(user.id, prefs, claimed);
      if (!ok) throw new Error("not delivered");
      if (channel === "EMAIL") counts.emails += 1;
      else counts.pushes += 1;
    } catch (error) {
      await release(user.id, channel, claimed);
      counts.failures += 1;
      console.error(`[reminders] ${channel} para ${user.id}: ${error instanceof Error ? error.message : "falha"}`);
    }
  }
  return counts;
}

export async function runReminders({ now = new Date(), deadlineMs = 20_000 } = {}): Promise<ReminderRunSummary> {
  const started = Date.now();
  const pushOn = pushConfigured();
  const summary: ReminderRunSummary = { users: 0, emails: 0, pushes: 0, failures: 0, complete: true };
  let cursor: string | undefined;

  while (true) {
    const batch = await prisma.user.findMany({
      take: BATCH_SIZE,
      orderBy: { id: "asc" },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        notificationPreference: {
          select: {
            emailEnabled: true,
            pushEnabled: true,
            kindBills: true,
            kindBudgets: true,
            kindGoals: true,
            digestHour: true,
            locale: true,
          },
        },
        _count: { select: { pushSubscriptions: true } },
      },
    });
    if (!batch.length) break;
    cursor = batch[batch.length - 1].id;

    for (let i = 0; i < batch.length; i += CONCURRENCY) {
      if (Date.now() - started > deadlineMs) {
        summary.complete = false;
        return summary;
      }
      const results = await Promise.all(
        batch.slice(i, i + CONCURRENCY).map((user) =>
          processUser(user, now, pushOn).catch((error) => {
            console.error(`[reminders] usuário ${user.id}: ${error instanceof Error ? error.message : "falha"}`);
            return { emails: 0, pushes: 0, failures: 1 };
          }),
        ),
      );
      for (const result of results) {
        summary.emails += result.emails;
        summary.pushes += result.pushes;
        summary.failures += result.failures;
      }
      summary.users += Math.min(CONCURRENCY, batch.length - i);
    }
    if (batch.length < BATCH_SIZE) break;
  }

  await prisma.notificationDelivery.deleteMany({
    where: { key: { contains: ":" }, sentAt: { lt: new Date(now.getTime() - 120 * 86_400_000) } },
  });
  return summary;
}
