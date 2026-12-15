"use server";

import { parseDay } from "@/lib/dates";
import { pluggyAllowedUser } from "@/lib/pluggy/connection";
import { resolvePluggyImportMode } from "@/lib/pluggy/import-mode";
import {
  normalizePluggyCoverageRange,
  summarizePluggyCoverage,
  type PluggyCoverageRange,
  type PluggyStatementCoverage,
} from "@/lib/pluggy/statement-coverage";
import { prisma } from "@/lib/prisma";

export type { PluggyStatementCoverage } from "@/lib/pluggy/statement-coverage";

export async function getPluggyStatementCoverage(
  requested?: Partial<PluggyCoverageRange>,
): Promise<PluggyStatementCoverage> {
  const user = await pluggyAllowedUser();
  const selection = normalizePluggyCoverageRange(requested);
  if (!user) return { enabled: false, ...selection, links: [] };

  const links = await prisma.pluggyLink.findMany({
    where: { userId: user.id, creditCardId: null, bankAccount: { is: { userId: user.id, archivedAt: null } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      bankAccountId: true,
      autoImportCard: true,
      importMode: true,
      syncRuns: {
        where: {
          userId: user.id,
          status: "success",
          trigger: { not: "consultation" },
          finishedAt: { not: null },
          issue: null,
          error: null,
          creditCardId: null,
          fromDay: { lte: parseDay(selection.range.to) },
          toDay: { gte: parseDay(selection.range.from) },
        },
        select: {
          bankAccountId: true,
          status: true,
          trigger: true,
          startedAt: true,
          finishedAt: true,
          fromDay: true,
          toDay: true,
          error: true,
          issue: true,
        },
      },
    },
  });

  return {
    enabled: true,
    ...selection,
    links: links.flatMap(({ id, name, bankAccountId, autoImportCard, importMode, syncRuns }) =>
      bankAccountId
        ? [
            {
              id,
              name,
              bankAccountId,
              canStageReview: resolvePluggyImportMode({ bankAccountId, autoImportCard, importMode }) !== "consult",
              ...summarizePluggyCoverage(
                selection.range,
                syncRuns.filter((run) => run.bankAccountId === bankAccountId),
              ),
            },
          ]
        : [],
    ),
  };
}
