import "server-only";

import { isoDay } from "@/lib/dates";
import { pluggyEnabled } from "@/lib/pluggy/config";
import { readReview } from "@/lib/pluggy/sync-review";
import { prisma } from "@/lib/prisma";
import { createStatementOwnerMatcher } from "@/lib/statement-match";
import { matchImportRules, type ImportRule, type ImportRuleMatchInput } from "./match";

const SAMPLE_LIMIT = 250;
const PREVIEW_LIMIT = 12;
const LINK_LIMIT = 20;

type FieldChange = { before: string | null; after: string | null };

type PreviewSource = ImportRuleMatchInput & {
  id: string;
  origin: "sample" | "history" | "pending";
  date: string | null;
  amountCents: number | null;
  storedDescription?: string;
  categoryId?: string | null;
  categoryName?: string | null;
  merchantId?: string | null;
  merchantName?: string | null;
  tags?: { id: string; name: string }[];
};

export type ImportRulePreviewRow = Pick<
  PreviewSource,
  "id" | "scope" | "origin" | "date" | "description" | "amountCents"
> & {
  changes: {
    description?: { before: string; after: string };
    category?: FieldChange;
    merchant?: FieldChange;
    tags?: FieldChange;
  };
};

const dates = [{ date: "desc" }, { id: "desc" }] as const;

export async function readRulePreviewSources(
  user: { id: string; name: string },
  scope: ImportRule["scope"],
): Promise<{ rows: PreviewSource[]; truncated: boolean }> {
  const active = { userId: user.id, archivedAt: null };
  const [bank, card, links] = await Promise.all([
    scope !== "card"
      ? prisma.transaction.findMany({
          where: {
            userId: user.id,
            kind: { in: ["ENTRADA", "SAIDA"] },
            account: { is: active },
            cofrinhoMovement: { is: null },
          },
          orderBy: [...dates],
          take: SAMPLE_LIMIT + 1,
          select: {
            id: true,
            kind: true,
            description: true,
            amount: true,
            date: true,
            category: { select: { id: true, name: true, userId: true } },
            merchant: { select: { id: true, name: true, userId: true } },
            tags: { select: { id: true, name: true } },
            statementImportIdentities: {
              where: { sourceDescription: { not: null } },
              orderBy: { linkedAt: "desc" },
              take: 1,
              select: { sourceDescription: true },
            },
          },
        })
      : [],
    scope !== "bank"
      ? prisma.cardExpense.findMany({
          where: { userId: user.id, card: { is: active } },
          orderBy: [...dates],
          take: SAMPLE_LIMIT + 1,
          select: {
            id: true,
            description: true,
            amount: true,
            date: true,
            category: { select: { id: true, name: true, userId: true } },
            merchant: { select: { id: true, name: true, userId: true } },
            tags: { select: { id: true, name: true } },
          },
        })
      : [],
    pluggyEnabled()
      ? prisma.pluggyLink.findMany({
          where: {
            userId: user.id,
            OR: [
              ...(scope !== "card" ? [{ bankAccount: { is: active } }] : []),
              ...(scope !== "bank" ? [{ creditCard: { is: active } }] : []),
            ],
          },
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          take: LINK_LIMIT + 1,
          select: { id: true, bankAccountId: true, pendingReview: true },
        })
      : [],
  ]);
  function storedTargets(entry: {
    category: { id: string; name: string; userId: string } | null;
    merchant: { id: string; name: string; userId: string | null } | null;
    tags: { id: string; name: string }[];
  }) {
    const category = entry.category?.userId === user.id ? entry.category : null;
    const merchant = entry.merchant?.userId === null || entry.merchant?.userId === user.id ? entry.merchant : null;
    return {
      categoryId: category?.id ?? null,
      categoryName: category?.name ?? null,
      merchantId: merchant?.id ?? null,
      merchantName: merchant?.name ?? null,
      tags: entry.tags,
    };
  }
  const history: PreviewSource[] = [
    ...bank.slice(0, SAMPLE_LIMIT).map((entry): PreviewSource => ({
      id: `bank:${entry.id}`,
      scope: "bank",
      kind: entry.kind === "ENTRADA" ? "RECEITA" : "DESPESA",
      origin: "history",
      date: isoDay(entry.date),
      amountCents: Math.abs(entry.amount.times(100).toNumber()) * (entry.kind === "ENTRADA" ? 1 : -1),
      description: entry.statementImportIdentities[0]?.sourceDescription ?? entry.description,
      storedDescription: entry.description,
      ...storedTargets(entry),
    })),
    ...card.slice(0, SAMPLE_LIMIT).map((entry): PreviewSource => ({
      id: `card:${entry.id}`,
      scope: "card",
      kind: "DESPESA",
      origin: "history",
      date: isoDay(entry.date),
      amountCents: entry.amount.times(100).toNumber(),
      description: entry.description,
      ...storedTargets(entry),
    })),
  ];
  const ownTransfer = createStatementOwnerMatcher(user.name);
  const pending = links.slice(0, LINK_LIMIT).flatMap((link) =>
    link.bankAccountId
      ? readReview(link.pendingReview, "bank").flatMap((row, index): PreviewSource[] =>
          row.invoicePayment || ownTransfer(row)
            ? []
            : [
                {
                  id: `pending:${link.id}:${index}`,
                  scope: "bank",
                  kind: row.amountCents > 0 ? "RECEITA" : "DESPESA",
                  origin: "pending",
                  date: row.date,
                  amountCents: row.amountCents,
                  description: row.description,
                  detail: row.detail,
                },
              ],
        )
      : readReview(link.pendingReview, "card").flatMap((row, index): PreviewSource[] =>
          row.issue
            ? []
            : [
                {
                  id: `pending:${link.id}:${index}`,
                  scope: "card",
                  kind: "DESPESA",
                  origin: "pending",
                  date: row.date,
                  amountCents: row.amountCents,
                  description: row.description,
                },
              ],
        ),
  );
  return {
    rows: [
      ...pending.sort((left, right) => (right.date ?? "").localeCompare(left.date ?? "")).slice(0, SAMPLE_LIMIT),
      ...history.sort((left, right) => (right.date ?? "").localeCompare(left.date ?? "")),
    ],
    truncated:
      bank.length > SAMPLE_LIMIT ||
      card.length > SAMPLE_LIMIT ||
      pending.length > SAMPLE_LIMIT ||
      links.length > LINK_LIMIT,
  };
}

export function summarizeImportRulePreview(
  rules: ImportRule[],
  draft: ImportRule,
  sources: { rows: PreviewSource[]; truncated: boolean },
) {
  const others = rules.filter(({ id }) => id !== draft.id);
  const proposed = [...others, draft];
  const categories = new Map(proposed.map((rule) => [rule.categoryId, rule.categoryName ?? null]));
  const merchants = new Map(proposed.map((rule) => [rule.merchantId, rule.merchantName ?? null]));
  const tagNames = new Map(proposed.flatMap((rule) => (rule.tags ?? []).map((tag) => [tag.id, tag.name] as const)));
  const preview: ImportRulePreviewRow[] = [];
  let affectedCount = 0;
  for (const row of sources.rows) {
    const before = matchImportRules(others, row);
    const after = matchImportRules(proposed, row);
    const changes: ImportRulePreviewRow["changes"] = {};
    if (after.description && after.description !== before.description) {
      const original = before.description ?? row.storedDescription ?? row.description;
      if (after.description !== original) changes.description = { before: original, after: after.description };
    }
    if (after.categoryId && after.categoryId !== (before.categoryId ?? row.categoryId)) {
      const original = before.categoryId ? (categories.get(before.categoryId) ?? null) : (row.categoryName ?? null);
      const target = categories.get(after.categoryId) ?? null;
      changes.category = { before: original, after: target };
    }
    if (after.merchantId && after.merchantId !== (before.merchantId ?? row.merchantId)) {
      const original = before.merchantId ? (merchants.get(before.merchantId) ?? null) : (row.merchantName ?? null);
      const target = merchants.get(after.merchantId) ?? null;
      changes.merchant = { before: original, after: target };
    }
    const labels = new Map([...tagNames, ...(row.tags ?? []).map((tag) => [tag.id, tag.name] as const)]);
    const merged = [...new Set([...(row.tags ?? []).map(({ id }) => id), ...(before.tagIds ?? [])])];
    const added = (after.tagIds ?? []).filter((id) => !merged.includes(id));
    if (added.length) {
      const join = (ids: string[]) => (ids.length ? ids.map((id) => labels.get(id) ?? id).join(", ") : null);
      changes.tags = { before: join(merged), after: join([...merged, ...added]) };
    }
    if (!Object.keys(changes).length) continue;
    affectedCount++;
    if (preview.length >= PREVIEW_LIMIT) continue;
    const { id, scope, origin, date, description, amountCents } = row;
    preview.push({ id, scope, origin, date, description, amountCents, changes });
  }
  return {
    rows: preview,
    affectedCount,
    sampledCount: sources.rows.length,
    truncated: sources.truncated || affectedCount > PREVIEW_LIMIT,
  };
}
