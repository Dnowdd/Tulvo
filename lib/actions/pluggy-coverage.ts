"use server";

import { parseDay } from "@/lib/dates";
import { pluggyAllowedUser } from "@/lib/pluggy/connection";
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
      syncRuns: {
        where: {
          userId: user.id,
          status: "success",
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
    links: links.flatMap(({ id, name, bankAccountId, syncRuns }) =>
      bankAccountId
        ? [
            {
              id,
              name,
              bankAccountId,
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
