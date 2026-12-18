"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";

type Result = { ok: true } | { ok: false; error: "notFound" | "current" | "failed" };

export async function revokeSessionById(id: string): Promise<Result> {
  const { session, user } = await requireSession();
  if (typeof id !== "string" || !id) return { ok: false, error: "notFound" };
  if (id === session.id) return { ok: false, error: "current" };
  const target = await prisma.session.findFirst({ where: { id, userId: user.id }, select: { token: true } });
  if (!target) return { ok: false, error: "notFound" };
  try {
    await auth.api.revokeSession({ headers: await headers(), body: { token: target.token } });
  } catch {
    return { ok: false, error: "failed" };
  }
  revalidatePath("/conta");
  return { ok: true };
}

export async function revokeOtherSessions(): Promise<Result> {
  await requireSession();
  try {
    await auth.api.revokeOtherSessions({ headers: await headers() });
  } catch {
    return { ok: false, error: "failed" };
  }
  revalidatePath("/conta");
  return { ok: true };
}
