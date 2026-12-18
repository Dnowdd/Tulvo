import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

const currentSession = cache(async () => auth.api.getSession({ headers: await headers() }));

export async function requireUser() {
  const session = await currentSession();
  if (!session) redirect("/login");
  return session.user;
}

export async function requireSession() {
  const session = await currentSession();
  if (!session) redirect("/login");
  return session;
}
