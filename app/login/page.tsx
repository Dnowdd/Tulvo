import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthView } from "@/components/auth/AuthView";
import { auth } from "@/lib/auth";
import { demoEnabled } from "@/lib/demo-config";
import { googleAuthEnabled } from "@/lib/social-auth";
import { safeRedirect } from "@/lib/safe-redirect";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.meta");
  return { title: t("login") };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; modo?: string; error?: string }>;
}) {
  const [{ next, modo, error }, session] = await Promise.all([
    searchParams,
    auth.api.getSession({ headers: await headers() }),
  ]);
  const target = safeRedirect(next);
  if (session) redirect(target);
  const initialMode = modo === "recuperar" ? "forgot" : modo === "cadastro" ? "signup" : "login";
  return (
    <AuthView
      next={target}
      initialMode={initialMode}
      demo={demoEnabled()}
      google={googleAuthEnabled()}
      oauthError={typeof error === "string" ? error : null}
    />
  );
}
