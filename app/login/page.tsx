import type { Metadata } from "next";
import { AuthView } from "@/components/auth/AuthView";
import { safeRedirect } from "@/lib/safe-redirect";

export const metadata: Metadata = {
  title: "Entrar",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; modo?: string }> }) {
  const { next, modo } = await searchParams;
  const initialMode = modo === "recuperar" ? "forgot" : modo === "cadastro" ? "signup" : "login";
  return <AuthView next={safeRedirect(next)} initialMode={initialMode} />;
}
