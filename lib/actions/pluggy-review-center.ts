"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { commitStatementImport } from "@/lib/actions/statement-import";
import { isoDay } from "@/lib/dates";
import { pluggyAllowedUser } from "@/lib/pluggy/connection";
import {
  bankReviewAddress,
  buildPluggyReviewCenter,
  pendingBankRows,
  type PluggyReviewCenterData,
} from "@/lib/pluggy/review-center";
import { bankReviewCsv } from "@/lib/pluggy/sync-review";
import { prisma } from "@/lib/prisma";
import { type ImportDecision, type ImportResult } from "@/lib/statement-import-types";

const DAY_MS = 86_400_000;
const transferInput = z.strictObject({
  sourceLinkId: z.string().min(1).max(100),
  sourceExternalId: z.string().min(1).max(255),
  counterpartLinkId: z.string().min(1).max(100),
  counterpartExternalId: z.string().min(1).max(255),
  version: z.string().regex(/^[\w-]{43}$/),
});

async function readReviewCenter(user: { id: string; name: string }) {
  const active = { userId: user.id, archivedAt: null };
  const links = await prisma.pluggyLink.findMany({
    where: { userId: user.id, OR: [{ bankAccount: { is: active } }, { creditCard: { is: active } }] },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      pendingReview: true,
      bankAccount: { select: { id: true, name: true, bank: true } },
      creditCard: { select: { id: true, name: true } },
    },
  });
  const pending = pendingBankRows(links);
  if (!pending.length) return { data: buildPluggyReviewCenter(links, [], user.name, new Set()), pending };
  const times = pending.map((row) => Date.parse(row.date)).filter(Number.isFinite);
  if (!times.length) return { data: buildPluggyReviewCenter(links, [], user.name, new Set()), pending };

  const idsByAccount = new Map<string, Set<string>>();
  for (const { accountId, externalId } of pending) {
    const ids = idsByAccount.get(accountId) ?? new Set<string>();
    ids.add(externalId);
    idsByAccount.set(accountId, ids);
  }
  const [entries, identities] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        userId: user.id,
        account: { archivedAt: null },
        date: {
          gte: new Date(Math.min(...times) - 3 * DAY_MS),
          lte: new Date(Math.max(...times) + 3 * DAY_MS),
        },
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        accountId: true,
        description: true,
        date: true,
        amount: true,
        categoryId: true,
        kind: true,
        cofrinhoMovement: { select: { id: true } },
        _count: { select: { statementImportIdentities: true } },
      },
    }),
    prisma.statementImportIdentity.findMany({
      where: {
        transaction: { userId: user.id },
        OR: [...idsByAccount].map(([accountId, ids]) => ({ accountId, externalId: { in: [...ids] } })),
      },
      select: { accountId: true, externalId: true },
    }),
  ]);
  const ledger = entries.map((entry) => ({
    id: entry.id,
    accountId: entry.accountId,
    description: entry.description,
    date: isoDay(entry.date),
    amountCents: Math.round(entry.amount.toNumber() * 100),
    categoryId: entry.categoryId,
    isTransfer: entry.kind === "MOVIMENTACAO" || Boolean(entry.cofrinhoMovement),
    hasStatementIdentity: entry._count.statementImportIdentities > 0,
  }));
  const linked = new Set(
    identities.flatMap(({ accountId, externalId }) => (externalId ? [bankReviewAddress(accountId, externalId)] : [])),
  );
  return { data: buildPluggyReviewCenter(links, ledger, user.name, linked), pending };
}

export async function loadPluggyReviewCenter(): Promise<PluggyReviewCenterData> {
  const user = await pluggyAllowedUser();
  if (!user) return { enabled: false, links: [], transfers: [], total: 0, totalsByReason: {} };
  return (await readReviewCenter(user)).data;
}

export async function confirmPluggyTransfer(
  input: z.input<typeof transferInput>,
): Promise<{ ok: true; data: ImportResult } | { ok: false; error: string }> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations("pluggyReview.errors");
  if (!user) return { ok: false, error: t("unavailable") };
  const validation = transferInput.safeParse(input);
  if (!validation.success) return { ok: false, error: t("stalePair") };

  const { sourceLinkId, sourceExternalId, counterpartLinkId, counterpartExternalId, version } = validation.data;
  const { data, pending } = await readReviewCenter(user);
  const pair = data.transfers.find(
    (transfer) =>
      transfer.sourceLinkId === sourceLinkId &&
      transfer.sourceExternalId === sourceExternalId &&
      transfer.counterpartLinkId === counterpartLinkId &&
      transfer.counterpartExternalId === counterpartExternalId &&
      transfer.version === version,
  );
  if (!pair) return { ok: false, error: t("stalePair") };

  const source = pending.find(({ linkId, externalId }) => linkId === sourceLinkId && externalId === sourceExternalId);
  if (!source) return { ok: false, error: t("stalePair") };

  const decision: ImportDecision = {
    line: 2,
    action: "import",
    transferAccountId: pair.to.accountId,
    confirmPendingTransfer: counterpartExternalId,
  };
  const form = new FormData();
  form.set("file", new File([bankReviewCsv([source])], "pluggy-transfer.csv", { type: "text/csv" }));
  form.set("accountId", pair.from.accountId);
  form.set("pluggyReviewLinkId", sourceLinkId);
  form.set("pluggyTransferVersion", version);
  form.set("decisions", JSON.stringify([decision]));
  return commitStatementImport(form);
}
