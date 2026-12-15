import "server-only";

import { getTranslations } from "next-intl/server";
import type { PluggyConnectionsDto } from "@/lib/actions/pluggy-connections";
import { listPluggyLinks } from "@/lib/actions/pluggy-links";
import { buildPluggyAlerts, type PluggyAlertsData } from "@/lib/pluggy/alerts";

type Result = { ok: true; data: PluggyAlertsData } | { ok: false; error: string };

async function loadFailure(): Promise<Result> {
  const t = await getTranslations("pluggyConnections.alerts");
  return { ok: false, error: t("loadError") };
}

export async function loadPluggyAlerts(diagnostics: PluggyConnectionsDto | null): Promise<Result> {
  if (diagnostics && (!diagnostics.enabled || !diagnostics.configured)) {
    return { ok: true, data: buildPluggyAlerts(diagnostics, []) };
  }
  try {
    const links = await listPluggyLinks();
    return links.ok ? { ok: true, data: buildPluggyAlerts(diagnostics, links.data) } : loadFailure();
  } catch {
    return loadFailure();
  }
}
