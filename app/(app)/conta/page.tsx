import type { Metadata } from "next";
import { ContaView } from "@/components/views/ContaView";
import { isDemoEmail } from "@/lib/demo-config";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Minha conta",
};

export default async function ContaPage() {
  const user = await requireUser();
  return (
    <ContaView
      name={user.name}
      email={user.email}
      createdAt={new Date(user.createdAt).toISOString()}
      demo={isDemoEmail(user.email)}
    />
  );
}
