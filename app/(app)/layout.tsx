import type { ReactNode } from "react";
import { requireUser } from "@/lib/session";
import { AppShell } from "@/components/layout/AppShell";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();

  return <AppShell user={{ name: user.name, email: user.email }}>{children}</AppShell>;
}
