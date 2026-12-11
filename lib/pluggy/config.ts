export function pluggyEnabled() {
  return process.env.PLUGGY_ENABLED === "on";
}

export interface PluggyStatus {
  enabled: boolean;
  configured: boolean;
  clientId: string | null;
  itemIds: string[];
}

export type PluggyMode = "off" | "setup" | "ready";

export function pluggyMode(status: PluggyStatus): PluggyMode {
  return !status.enabled ? "off" : status.configured ? "ready" : "setup";
}

export const PLUGGY_MAX_ITEMS = 5;
export const PLUGGY_MAX_DAYS = 365;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
