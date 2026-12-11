"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { auth } from "@/lib/auth";
import { DEMO_EMAIL, DEMO_PASSWORD, demoEnabled } from "@/lib/demo-config";

export async function startDemo(): Promise<{ error: string } | void> {
  const t = await getTranslations("auth.demo.errors");
  if (!demoEnabled()) return { error: t("unavailable") };
  try {
    await auth.api.signInEmail({ body: { email: DEMO_EMAIL, password: DEMO_PASSWORD }, headers: await headers() });
  } catch {
    return { error: t("notSeeded") };
  }
  redirect("/");
}
