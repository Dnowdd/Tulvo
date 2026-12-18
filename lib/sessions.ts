import "server-only";
import { auth } from "@/lib/auth";
import { maskIp, parseUserAgent, type DeviceKind } from "@/lib/user-agent";

export interface ActiveSessionDTO {
  id: string;
  browser: string | null;
  os: string | null;
  device: DeviceKind;
  ip: string | null;
  lastActive: string;
  createdAt: string;
  current: boolean;
}

export async function listActiveSessions(userId: string, currentSessionId: string): Promise<ActiveSessionDTO[]> {
  const context = await auth.$context;
  const now = Date.now();
  const sessions = await context.internalAdapter.listSessions(userId, { onlyActiveSessions: true });
  return sessions
    .filter((session) => new Date(session.expiresAt).getTime() > now)
    .map((session) => ({
      id: session.id,
      ...parseUserAgent(session.userAgent),
      ip: maskIp(session.ipAddress),
      lastActive: new Date(session.updatedAt ?? session.createdAt).toISOString(),
      createdAt: new Date(session.createdAt).toISOString(),
      current: session.id === currentSessionId,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current) || b.lastActive.localeCompare(a.lastActive));
}
