import "server-only";
import { WebPushError, sendNotification } from "web-push";
import { prisma } from "@/lib/prisma";

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

function vapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  const subject =
    process.env.VAPID_SUBJECT?.trim() || `mailto:${process.env.CONTACT_EMAIL?.trim() || "contato@localhost"}`;
  return { subject, publicKey, privateKey };
}

export const pushConfigured = () => vapid() !== null;

export const vapidPublicKey = () => vapid()?.publicKey ?? null;

export interface PushResult {
  delivered: number;
  failed: number;
  removed: number;
}

export async function sendPushToUser(userId: string, payload: PushPayload): Promise<PushResult> {
  const details = vapid();
  const result: PushResult = { delivered: 0, failed: 0, removed: 0 };
  if (!details) return result;
  const devices = await prisma.pushSubscription.findMany({ where: { userId } });
  const body = JSON.stringify(payload);
  for (const device of devices) {
    try {
      await sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, body, {
        TTL: 60 * 60 * 24,
        urgency: "normal",
        timeout: 10_000,
        vapidDetails: details,
      });
      result.delivered += 1;
      await prisma.pushSubscription.update({ where: { id: device.id }, data: { lastUsedAt: new Date() } });
    } catch (error) {
      if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) {
        await prisma.pushSubscription.deleteMany({ where: { id: device.id } });
        result.removed += 1;
      } else {
        result.failed += 1;
        console.error(`[push] ${error instanceof Error ? error.message : "falha ao enviar"}`);
      }
    }
  }
  return result;
}
