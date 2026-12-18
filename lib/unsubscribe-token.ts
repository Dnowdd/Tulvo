import { createHmac, timingSafeEqual } from "node:crypto";
import { REMINDER_KINDS, type ReminderKind } from "@/lib/reminders-core";

export const UNSUBSCRIBE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export type UnsubscribeKind = "digest" | ReminderKind;

export interface UnsubscribePayload {
  userId: string;
  kind: UnsubscribeKind;
}

const sign = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest("base64url");

export function signUnsubscribeToken(payload: UnsubscribePayload, secret: string, now = Date.now()) {
  const body = Buffer.from(
    JSON.stringify({ u: payload.userId, k: payload.kind, e: now + UNSUBSCRIBE_TTL_MS }),
  ).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

export function verifyUnsubscribeToken(token: unknown, secret: string, now = Date.now()): UnsubscribePayload | null {
  if (typeof token !== "string" || !secret) return null;
  const [body, signature, ...rest] = token.split(".");
  if (!body || !signature || rest.length) return null;
  const expected = Buffer.from(sign(body, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    const known = data.k === "digest" || REMINDER_KINDS.includes(data.k);
    if (typeof data.u !== "string" || !known || typeof data.e !== "number") return null;
    if (data.e < now) return null;
    return { userId: data.u, kind: data.k };
  } catch {
    return null;
  }
}
