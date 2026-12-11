import type { Metadata } from "next";
import { ContaView } from "@/components/views/ContaView";
import { getAiStatus } from "@/lib/ai/client";
import { isDemoEmail } from "@/lib/demo-config";
import { listOwnMerchants } from "@/lib/merchants/data";
import { getPluggyStatus } from "@/lib/pluggy/status";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Minha conta",
};

export default async function ContaPage() {
  const user = await requireUser();
  const [ai, pluggy, merchants] = await Promise.all([
    getAiStatus(user),
    getPluggyStatus(user),
    listOwnMerchants(user.id),
  ]);
  return (
    <ContaView
      name={user.name}
      email={user.email}
      createdAt={new Date(user.createdAt).toISOString()}
      ai={ai}
      pluggy={pluggy}
      merchants={merchants}
      demo={isDemoEmail(user.email)}
    />
  );
}
