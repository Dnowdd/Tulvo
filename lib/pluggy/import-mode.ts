export const pluggyImportModes = ["consult", "review", "automatic"] as const;

export type PluggyImportMode = (typeof pluggyImportModes)[number];

export function resolvePluggyImportMode(link: {
  importMode: PluggyImportMode | null;
  bankAccountId: string | null;
  autoImportCard: boolean;
}): PluggyImportMode {
  return link.importMode ?? (link.bankAccountId || link.autoImportCard ? "automatic" : "review");
}
