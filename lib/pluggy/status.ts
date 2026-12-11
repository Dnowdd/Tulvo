import "server-only";
import { isDemoEmail } from "@/lib/demo-config";
import { pluggyEnabled, type PluggyStatus } from "@/lib/pluggy/config";
import { prisma } from "@/lib/prisma";

export async function getPluggyStatus(user: { id: string; email: string }): Promise<PluggyStatus> {
  if (!pluggyEnabled() || isDemoEmail(user.email)) {
    return { enabled: false, configured: false, clientId: null, itemIds: [] };
  }
  const settings = await prisma.pluggySettings.findUnique({
    where: { userId: user.id },
    select: { clientId: true, itemIds: true },
  });
  return {
    enabled: true,
    configured: Boolean(settings),
    clientId: settings?.clientId ?? null,
    itemIds: settings?.itemIds ?? [],
  };
}
