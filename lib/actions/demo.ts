"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { DEMO_EMAIL, DEMO_PASSWORD, demoEnabled } from "@/lib/demo-config";

export async function startDemo(): Promise<{ error: string } | void> {
  if (!demoEnabled()) return { error: "A demonstração não está disponível neste servidor." };
  try {
    await auth.api.signInEmail({ body: { email: DEMO_EMAIL, password: DEMO_PASSWORD }, headers: await headers() });
  } catch {
    return { error: "A conta de demonstração ainda não foi criada. Rode npm run db:seed-demo." };
  }
  redirect("/");
}
