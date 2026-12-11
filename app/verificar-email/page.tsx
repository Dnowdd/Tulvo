import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { VerifyEmailView } from "@/components/auth/VerifyEmailView";
import { auth } from "@/lib/auth";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.meta");
  return { title: t("verifyEmail") };
}

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ error }, session] = await Promise.all([searchParams, auth.api.getSession({ headers: await headers() })]);
  if (session?.user.emailVerified) redirect("/");
  if (!error) redirect("/login");
  return <VerifyEmailView expired={error === "TOKEN_EXPIRED"} />;
}
