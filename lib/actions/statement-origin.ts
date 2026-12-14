"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { statementOriginDto, type StatementOriginDto } from "@/lib/statement-origin";

export type { StatementOriginDto } from "@/lib/statement-origin";

const inputSchema = z.object({ id: z.string().min(1).max(100), kind: z.enum(["bank", "card"]) });
type Result = { ok: true; data: StatementOriginDto } | { ok: false; error: string };

export async function loadStatementOrigin(input: z.input<typeof inputSchema>): Promise<Result> {
  const user = await requireUser();
  const t = await getTranslations("extrato.provenance.errors");
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("notFound") };
  const { id, kind } = parsed.data;

  try {
    if (kind === "bank") {
      const row = await prisma.transaction.findFirst({
        where: { id, userId: user.id, account: { is: { userId: user.id } } },
        select: {
          id: true,
          createdAt: true,
          importOrigin: true,
          statementImportIdentities: {
            where: { account: { is: { userId: user.id } } },
            select: { origin: true, linkedAt: true, matchReason: true },
            orderBy: { linkedAt: { sort: "desc", nulls: "last" } },
          },
        },
      });
      if (!row) return { ok: false, error: t("notFound") };
      return { ok: true, data: statementOriginDto(kind, row, row.statementImportIdentities) };
    }

    const row = await prisma.cardExpense.findFirst({
      where: { id, userId: user.id, card: { is: { userId: user.id } } },
      select: {
        id: true,
        createdAt: true,
        importOrigin: true,
        cardId: true,
        pluggyTransaction: { select: { creditCardId: true, linkedAt: true, matchReason: true } },
      },
    });
    if (!row) return { ok: false, error: t("notFound") };
    const link = row.pluggyTransaction;
    return {
      ok: true,
      data: statementOriginDto(
        kind,
        row,
        link && link.creditCardId === row.cardId ? [{ ...link, origin: "pluggy" }] : [],
      ),
    };
  } catch {
    return { ok: false, error: t("failed") };
  }
}
