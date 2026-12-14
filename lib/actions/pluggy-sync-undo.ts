"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { Prisma } from "@/lib/generated/prisma/client";
import {
  readUndoEntries,
  readUndoKeys,
  undoPreview,
  undoTokenPattern,
  type PluggyUndoEntry,
  type PluggyUndoInspection,
  type PluggyUndoPreview,
} from "@/lib/pluggy/sync-undo";
import { applyBankUndo, inspectBankUndo } from "@/lib/pluggy/undo-bank";
import { applyCardUndo, inspectCardUndo } from "@/lib/pluggy/undo-card";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { MAX_STATEMENT_ROWS } from "@/lib/statement-import-types";

export type { PluggyUndoPreview, PluggyUndoReason, PluggyUndoRow } from "@/lib/pluggy/sync-undo";

const undoRunFields = {
  id: true,
  bankAccountId: true,
  creditCardId: true,
  status: true,
  startedAt: true,
  finishedAt: true,
  added: true,
  entries: true,
  undoneAt: true,
  undoResult: true,
} satisfies Prisma.PluggySyncRunSelect;

type UndoRun = Prisma.PluggySyncRunGetPayload<{ select: typeof undoRunFields }>;
type UndoErrorCode = "stale" | "invalid" | "failed" | "notFound";
type Failure = { ok: false; error: string; code: UndoErrorCode };
type Result<T> = { ok: true; data: T } | Failure;

const runIdInput = z.string().min(1).max(100);
const token = z.string().regex(undoTokenPattern);
const undoInput = z.object({
  runId: runIdInput,
  keys: z.array(token).min(1).max(MAX_STATEMENT_ROWS),
  version: token,
});

class UndoSyncError extends Error {
  constructor(readonly code: UndoErrorCode) {
    super(code);
  }
}

async function undoFailure(error: unknown): Promise<Failure> {
  const code = error instanceof UndoSyncError ? error.code : "failed";
  const t = await getTranslations("pluggyHistory.undo.errors");
  return { ok: false, code, error: t(code) };
}

async function undoTransaction<T>(callback: (tx: Prisma.TransactionClient) => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(callback, { isolationLevel: "Serializable", timeout: 15_000 });
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? error.code : null;
      if (attempt === 2 || code !== "P2034") throw error;
    }
  }
}

async function loadUndoRun(tx: Prisma.TransactionClient, userId: string, id: string) {
  const run = await tx.pluggySyncRun.findFirst({ where: { id, userId }, select: undoRunFields });
  if (!run) throw new UndoSyncError("notFound");
  return run;
}

async function inspectRun(
  tx: Prisma.TransactionClient,
  userId: string,
  run: UndoRun,
): Promise<{ preview: PluggyUndoPreview; entries: PluggyUndoEntry[]; undone: Set<string> }> {
  const none = new Set<string>();
  const noInspections = new Map<string, PluggyUndoInspection>();
  const verifiedWindow = run.finishedAt && run.finishedAt >= run.startedAt;
  if (
    (run.status !== "success" && run.status !== "partial") ||
    !verifiedWindow ||
    !run.finishedAt ||
    Boolean(run.bankAccountId) === Boolean(run.creditCardId)
  ) {
    return { preview: undoPreview(run.id, [], none, noInspections, "unavailable"), entries: [], undone: none };
  }
  const { entries, reason } = readUndoEntries(run.entries, run.bankAccountId ? "bank" : "card", run.added);
  if (reason) return { preview: undoPreview(run.id, entries, none, noInspections, reason), entries, undone: none };

  const undone = readUndoKeys(run.undoResult, run.undoneAt, entries);
  if (!undone) {
    return { preview: undoPreview(run.id, entries, none, noInspections, "unavailable"), entries, undone: none };
  }

  const remaining = entries.filter(({ key }) => !undone.has(key));
  if (!remaining.length) {
    return { preview: undoPreview(run.id, entries, undone, noInspections, "already_undone"), entries, undone };
  }
  const window = { startedAt: run.startedAt, finishedAt: run.finishedAt };
  const inspections = run.bankAccountId
    ? await inspectBankUndo(tx, userId, run.bankAccountId, remaining, window)
    : run.creditCardId
      ? await inspectCardUndo(tx, userId, run.creditCardId, remaining, window)
      : noInspections;
  return { preview: undoPreview(run.id, entries, undone, inspections, null), entries, undone };
}

export async function previewPluggySyncUndo(runId: string): Promise<Result<PluggyUndoPreview>> {
  const user = await requireUser();
  if (!runIdInput.safeParse(runId).success) return undoFailure(new UndoSyncError("notFound"));
  try {
    const preview = await undoTransaction(async (tx) => {
      const run = await loadUndoRun(tx, user.id, runId);
      return (await inspectRun(tx, user.id, run)).preview;
    });
    return { ok: true, data: preview };
  } catch (error) {
    return undoFailure(error);
  }
}

export async function undoPluggySyncRun(
  input: z.input<typeof undoInput>,
): Promise<Result<{ removed: number; detached: number; remaining: number }>> {
  const user = await requireUser();
  const parsed = undoInput.safeParse(input);
  if (!parsed.success) return undoFailure(new UndoSyncError("invalid"));
  const { runId, version } = parsed.data;
  const requested = new Set(parsed.data.keys);
  if (requested.size !== parsed.data.keys.length) return undoFailure(new UndoSyncError("invalid"));

  try {
    const result = await undoTransaction(async (tx) => {
      const run = await loadUndoRun(tx, user.id, runId);
      const { preview, entries, undone } = await inspectRun(tx, user.id, run);
      if (preview.version !== version) throw new UndoSyncError("stale");
      const eligible = new Set(preview.rows.filter(({ eligible }) => eligible).map(({ key }) => key));
      if (preview.reason || [...requested].some((key) => !eligible.has(key))) throw new UndoSyncError("invalid");

      const selected = entries.filter(({ key }) => requested.has(key));
      if (run.bankAccountId) await applyBankUndo(tx, user.id, run.bankAccountId, selected);
      else if (run.creditCardId) await applyCardUndo(tx, user.id, run.creditCardId, selected);
      else throw new UndoSyncError("invalid");

      const keys = [...undone, ...requested];
      const applied = new Set(keys);
      const totalRemoved = entries.filter(({ key, status }) => applied.has(key) && status === "created").length;
      const recorded = await tx.pluggySyncRun.updateMany({
        where: { id: run.id, userId: user.id, undoneAt: run.undoneAt },
        data: {
          undoneAt: new Date(),
          undoResult: { keys, removed: totalRemoved, detached: keys.length - totalRemoved },
        },
      });
      if (recorded.count !== 1) throw new UndoSyncError("stale");

      const removed = selected.filter(({ status }) => status === "created").length;
      return { removed, detached: selected.length - removed, remaining: eligible.size - selected.length };
    });
    revalidatePath("/", "layout");
    return { ok: true, data: result };
  } catch (error) {
    return undoFailure(error);
  }
}
