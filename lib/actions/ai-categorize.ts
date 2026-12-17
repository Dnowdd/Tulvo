"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import * as z from "zod/v4";
import {
  CATEGORIZE_BATCH_SIZE,
  CATEGORIZE_MAX_ROWS,
  expectedKind,
  ruleKey,
  type CategorizeSource,
  type ConfidenceLevel,
} from "@/lib/ai/categorize";
import { countUncategorized, loadUncategorized } from "@/lib/ai/categorize-data";
import { requestCategorySuggestions, type CategorizeFailure } from "@/lib/ai/categorize-request";
import { describeAiError, getAiClient } from "@/lib/ai/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface CategorizeReviewItem {
  id: string;
  source: CategorizeSource;
  description: string;
  merchantName: string | null;
  amount: number;
  date: string;
  where: string;
  categoryId: string | null;
  confidence: number;
  level: ConfidenceLevel | null;
}

export interface CategorizeReview {
  items: CategorizeReviewItem[];
  more: number;
  ruleKeys: string[];
}

async function failure(reason: CategorizeFailure) {
  const t = await getTranslations("ai.errors");
  if (reason === "refusal") return t("refusal");
  if (reason === "incomplete") return t("incomplete");
  if (reason === "malformed") return t("categorizeMalformed");
  return describeAiError(reason.api);
}

const excludeInput = z.array(z.string().min(1).max(64)).max(2000);

export async function suggestEntryCategories(exclude: string[] = []): Promise<Result<CategorizeReview>> {
  const user = await requireUser();
  const t = await getTranslations("ai.errors");
  const skip = excludeInput.safeParse(exclude);
  if (!skip.success) return { ok: false, error: t("categorizeInvalid") };
  const ai = await getAiClient(user);
  if (!ai) return { ok: false, error: t("configure") };

  const [entries, categories, rules] = await Promise.all([
    loadUncategorized(user.id, CATEGORIZE_BATCH_SIZE, skip.data),
    prisma.category.findMany({ where: { userId: user.id }, select: { id: true, name: true, kind: true } }),
    prisma.importRule.findMany({
      where: { userId: user.id },
      select: { scope: true, operator: true, normalizedPattern: true },
    }),
  ]);
  const ruleKeys = rules.map((rule) => ruleKey(rule.scope, rule.operator, rule.normalizedPattern));
  if (entries.length === 0) return { ok: true, data: { items: [], more: 0, ruleKeys } };
  if (categories.length === 0) return { ok: false, error: t("categorizeNoCategories") };

  const [result, more] = await Promise.all([
    requestCategorySuggestions(ai, entries, categories, [user.name, user.email]),
    countUncategorized(user.id, [...skip.data, ...entries.map((entry) => entry.id)]),
  ]);
  if (!result.ok) return { ok: false, error: await failure(result.reason) };
  const byId = new Map(result.suggestions.map((suggestion) => [`${suggestion.source}:${suggestion.id}`, suggestion]));
  const items = entries.map((entry): CategorizeReviewItem => {
    const suggestion = byId.get(`${entry.source}:${entry.id}`);
    return {
      id: entry.id,
      source: entry.source,
      description: entry.description,
      merchantName: entry.merchantName,
      amount: entry.amount,
      date: entry.date,
      where: entry.where,
      categoryId: suggestion?.categoryId ?? null,
      confidence: suggestion?.confidence ?? 0,
      level: suggestion?.level ?? null,
    };
  });
  return { ok: true, data: { items, more, ruleKeys } };
}

const applyInput = z
  .array(
    z.object({
      id: z.string().min(1).max(64),
      source: z.enum(["transaction", "card"]),
      categoryId: z.string().min(1).max(64),
    }),
  )
  .min(1)
  .max(CATEGORIZE_MAX_ROWS);

export async function applyEntryCategories(
  input: z.input<typeof applyInput>,
): Promise<Result<{ applied: number; skipped: number }>> {
  const user = await requireUser();
  const t = await getTranslations("ai.errors");
  const parsed = applyInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("categorizeInvalid") };
  const items = parsed.data;

  const categoryIds = [...new Set(items.map((item) => item.categoryId))];
  const transactionIds = items.filter((item) => item.source === "transaction").map((item) => item.id);
  const cardIds = items.filter((item) => item.source === "card").map((item) => item.id);

  try {
    const applied = await prisma.$transaction(async (db) => {
      const [categories, transactions, cardExpenses] = await Promise.all([
        db.category.findMany({ where: { userId: user.id, id: { in: categoryIds } }, select: { id: true, kind: true } }),
        transactionIds.length
          ? db.transaction.findMany({
              where: {
                userId: user.id,
                id: { in: transactionIds },
                categoryId: null,
                kind: { in: ["ENTRADA", "SAIDA"] },
              },
              select: { id: true, amount: true },
            })
          : [],
        cardIds.length
          ? db.cardExpense.findMany({
              where: { userId: user.id, id: { in: cardIds }, categoryId: null, adjustmentKind: null },
              select: { id: true },
            })
          : [],
      ]);
      const kinds = new Map(categories.map((category) => [category.id, category.kind]));
      const amounts = new Map(transactions.map((row) => [row.id, row.amount.toNumber()]));
      const openCards = new Set(cardExpenses.map((row) => row.id));
      const groups = new Map<string, { source: CategorizeSource; categoryId: string; ids: string[] }>();
      for (const item of items) {
        const kind = kinds.get(item.categoryId);
        const amount = item.source === "transaction" ? amounts.get(item.id) : openCards.has(item.id) ? -1 : undefined;
        if (!kind || amount === undefined || kind !== expectedKind(amount)) continue;
        const key = `${item.source}:${item.categoryId}`;
        const group = groups.get(key) ?? { source: item.source, categoryId: item.categoryId, ids: [] };
        group.ids.push(item.id);
        groups.set(key, group);
      }
      let count = 0;
      for (const group of groups.values()) {
        const where = { userId: user.id, id: { in: group.ids }, categoryId: null };
        const data = { categoryId: group.categoryId };
        const updated =
          group.source === "transaction"
            ? await db.transaction.updateMany({ where, data })
            : await db.cardExpense.updateMany({ where, data });
        count += updated.count;
      }
      return count;
    });
    revalidatePath("/", "layout");
    return { ok: true, data: { applied, skipped: items.length - applied } };
  } catch (error) {
    console.error("apply categories failed", error);
    return { ok: false, error: t("categorizeApply") };
  }
}
