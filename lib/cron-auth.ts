import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value: string) => createHash("sha256").update(value).digest();

export function isCronAuthorized(headers: { get(name: string): string | null }, secret: string | undefined): boolean {
  if (!secret) return false;
  const expected = digest(secret);
  const bearer = headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const candidates = [headers.get("x-cron-secret"), bearer].filter((value): value is string => Boolean(value));
  return candidates.map((value) => timingSafeEqual(digest(value), expected)).some(Boolean);
}
