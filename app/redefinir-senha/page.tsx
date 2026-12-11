import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ResetPasswordView } from "@/components/auth/ResetPasswordView";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.meta");
  return { title: t("resetPassword") };
}

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  return <ResetPasswordView token={error ? null : (token ?? null)} />;
}
