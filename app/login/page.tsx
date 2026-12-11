import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthView } from "@/components/auth/AuthView";
import { auth } from "@/lib/auth";
import { demoEnabled } from "@/lib/demo-config";
import { safeRedirect } from "@/lib/safe-redirect";

export const metadata: Metadata = {
  title: "Entrar",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; modo?: string }> }) {
  const [{ next, modo }, session] = await Promise.all([
    searchParams,
    auth.api.getSession({ headers: await headers() }),
  ]);
  const target = safeRedirect(next);
  if (session) redirect(target);
  const initialMode = modo === "recuperar" ? "forgot" : modo === "cadastro" ? "signup" : "login";
  return <AuthView next={target} initialMode={initialMode} demo={demoEnabled()} />;
}
