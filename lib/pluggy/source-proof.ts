import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

const VALIDITY = 24 * 60 * 60 * 1000;

function signature(userId: string, data: Uint8Array, expires: number) {
  const secret = process.env.BETTER_AUTH_SECRET || process.env.AI_ENCRYPTION_KEY;
  if (!secret) throw new Error("Missing signing key.");
  return createHmac("sha256", secret)
    .update(JSON.stringify(["tulvo-pluggy-statement-v1", userId, expires]))
    .update(data)
    .digest();
}

export function signPluggyStatement(userId: string, csv: string) {
  const expires = Date.now() + VALIDITY;
  return `${expires}.${signature(userId, new TextEncoder().encode(csv), expires).toString("base64url")}`;
}

export function verifyPluggyStatement(userId: string, data: Uint8Array, proof: string) {
  if (!/^\d{13}\.[A-Za-z0-9_-]{43}$/.test(proof)) return false;
  const [rawExpires, encoded] = proof.split(".");
  const expires = Number(rawExpires);
  if (!Number.isSafeInteger(expires) || expires <= Date.now() || expires > Date.now() + VALIDITY) return false;
  const expected = signature(userId, data, expires);
  const received = Buffer.from(encoded, "base64url");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
