"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { isoDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import {
  historyStatus,
  historyTrigger,
  readHistoryEntries,
  type PluggySyncRunDetailDto,
  type PluggySyncRunDto,
} from "@/lib/pluggy/sync-history";
import { readPluggySyncStatus } from "@/lib/pluggy/sync-status";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export type { PluggySyncRunDetailDto, PluggySyncRunDto } from "@/lib/pluggy/sync-history";

const HISTORY_PAGE_SIZE = 25;
const recordId = z.string().min(1).max(100);
const listInput = z.object({ cursor: recordId.optional(), linkId: recordId.optional() }).optional();
const summaryFields = {
  id: true,
  linkId: true,
  bankAccountId: true,
  creditCardId: true,
  sourceName: true,
  sourceLast4: true,
  trigger: true,
  status: true,
  startedAt: true,
  finishedAt: true,
  fromDay: true,
  toDay: true,
  added: true,
  alreadyPresent: true,
  review: true,
  error: true,
  issue: true,
} satisfies Prisma.PluggySyncRunSelect;

type HistorySummary = Prisma.PluggySyncRunGetPayload<{ select: typeof summaryFields }>;
type Result<T> = { ok: true; data: T } | { ok: false; error: string };

function runDto(run: HistorySummary, abandonedError: string): PluggySyncRunDto {
  const status = historyStatus(run.status, run.startedAt);
  return {
    id: run.id,
    linkId: run.linkId,
    bankAccountId: run.bankAccountId,
    creditCardId: run.creditCardId,
    sourceName: run.sourceName,
    sourceLast4: run.sourceLast4,
    added: run.added,
    alreadyPresent: run.alreadyPresent,
    review: run.review,
    trigger: historyTrigger(run.trigger),
    status,
    error: run.status === "running" && status === "failed" ? abandonedError : run.error,
    issue: readPluggySyncStatus({ issue: run.issue }).issue,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    fromDay: isoDay(run.fromDay),
    toDay: isoDay(run.toDay),
  };
}

export async function listPluggySyncRuns(
  options?: z.input<typeof listInput>,
): Promise<Result<{ runs: PluggySyncRunDto[]; nextCursor: string | null }>> {
  const user = await requireUser();
  const t = await getTranslations("pluggyHistory");
  const parsed = listInput.safeParse(options);
  if (!parsed.success) return { ok: false, error: t("error.listFailed") };

  const { cursor, linkId } = parsed.data ?? {};
  const scope = { userId: user.id, linkId };
  try {
    const after = cursor
      ? await prisma.pluggySyncRun.findFirst({ where: { ...scope, id: cursor }, select: { startedAt: true, id: true } })
      : null;
    if (cursor && !after) return { ok: false, error: t("error.notFound") };
    const rows = await prisma.pluggySyncRun.findMany({
      where: {
        ...scope,
        OR: after
          ? [{ startedAt: { lt: after.startedAt } }, { startedAt: after.startedAt, id: { lt: after.id } }]
          : undefined,
      },
      select: summaryFields,
      orderBy: [{ startedAt: "desc" }, { id: "desc" }],
      take: HISTORY_PAGE_SIZE + 1,
    });
    const syncT = await getTranslations("pluggySync");
    const runs = rows.slice(0, HISTORY_PAGE_SIZE).map((row) => runDto(row, syncT("failed")));
    return { ok: true, data: { runs, nextCursor: rows.length > HISTORY_PAGE_SIZE ? (runs.at(-1)?.id ?? null) : null } };
  } catch {
    return { ok: false, error: t("error.listFailed") };
  }
}

export async function loadPluggySyncRun(id: string): Promise<Result<PluggySyncRunDetailDto>> {
  const user = await requireUser();
  const t = await getTranslations("pluggyHistory");
  if (!recordId.safeParse(id).success) return { ok: false, error: t("error.notFound") };

  try {
    const row = await prisma.pluggySyncRun.findFirst({
      where: { id, userId: user.id },
      select: { ...summaryFields, entries: true },
    });
    if (!row) return { ok: false, error: t("error.notFound") };
    const { entries, ...counts } = readHistoryEntries(row.entries);
    const bankIds = entries.flatMap(({ id, kind }) => (kind === "bank" && id ? [id] : []));
    const cardIds = entries.flatMap(({ id, kind }) => (kind === "card" && id ? [id] : []));
    const [bank, card, syncT] = await Promise.all([
      row.bankAccountId
        ? prisma.bankAccount.findFirst({
            where: { id: row.bankAccountId, userId: user.id, archivedAt: null },
            select: {
              id: true,
              transactions: { where: { id: { in: bankIds }, userId: user.id }, select: { id: true, date: true } },
            },
          })
        : null,
      row.creditCardId
        ? prisma.creditCard.findFirst({
            where: { id: row.creditCardId, userId: user.id, archivedAt: null },
            select: {
              id: true,
              expenses: { where: { id: { in: cardIds }, userId: user.id }, select: { id: true, date: true } },
            },
          })
        : null,
      getTranslations("pluggySync"),
    ]);
    const bankFound = new Map(bank?.transactions.map(({ id, date }) => [id, date]));
    const cardFound = new Map(card?.expenses.map(({ id, date }) => [id, date]));
    return {
      ok: true,
      data: {
        ...runDto(row, syncT("failed")),
        ...counts,
        bankAccountId: bank?.id ?? null,
        creditCardId: card?.id ?? null,
        entries: entries.map((entry) => {
          const date = entry.id ? (entry.kind === "bank" ? bankFound : cardFound).get(entry.id) : null;
          return { ...entry, id: date ? entry.id : null, localDate: date ? isoDay(date) : null };
        }),
      },
    };
  } catch {
    return { ok: false, error: t("error.detailFailed") };
  }
}
