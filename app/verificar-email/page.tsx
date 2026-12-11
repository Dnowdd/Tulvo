import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { VerifyEmailView } from "@/components/auth/VerifyEmailView";
import { auth } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Confirmar e-mail",
};

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ error }, session] = await Promise.all([searchParams, auth.api.getSession({ headers: await headers() })]);
  if (session?.user.emailVerified) redirect("/");
  if (!error) redirect("/login");
  return <VerifyEmailView expired={error === "TOKEN_EXPIRED"} />;
}
