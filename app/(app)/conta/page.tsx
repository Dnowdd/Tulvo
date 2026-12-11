import type { Metadata } from "next";
import { ContaView } from "@/components/views/ContaView";
import { getAiStatus } from "@/lib/ai/client";
import { isDemoEmail } from "@/lib/demo-config";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Minha conta",
};

export default async function ContaPage() {
  const user = await requireUser();
  const ai = await getAiStatus(user);
  return (
    <ContaView
      name={user.name}
      email={user.email}
      createdAt={new Date(user.createdAt).toISOString()}
      ai={ai}
      demo={isDemoEmail(user.email)}
    />
  );
}
