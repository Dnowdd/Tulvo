"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { Prisma } from "@/lib/generated/prisma/client";
import {
  importRuleDTO,
  importRuleSelect,
  loadImportRules,
  MAX_IMPORT_RULES,
  type ImportRuleDTO,
} from "@/lib/import-rules/data";
import type { ImportRule } from "@/lib/import-rules/match";
import { readRulePreviewSources, summarizeImportRulePreview } from "@/lib/import-rules/preview";
import { visibleMerchants } from "@/lib/merchants/data";
import { normalizeText } from "@/lib/merchants/match";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { TAGS_PER_ENTRY_MAX } from "@/lib/tag-math";
import { getTags, ownedTagIds } from "@/lib/tags";

export type { ImportRuleDTO } from "@/lib/import-rules/data";
export type { ImportRulePreviewRow } from "@/lib/import-rules/preview";

const idInput = z.string().trim().min(1).max(255);
const ruleInput = z.object({
  id: idInput.optional(),
  scope: z.enum(["all", "bank", "card"]),
  operator: z.enum(["exact", "contains"]),
  pattern: z.string().trim().min(2).max(120),
  enabled: z.boolean(),
  description: z.string().trim().max(80).nullish(),
  categoryId: idInput.nullish(),
  merchantId: idInput.nullish(),
  tagIds: z.array(idInput).max(TAGS_PER_ENTRY_MAX).optional(),
});
const previewInput = ruleInput.extend({
  sampleText: z.string().trim().max(255).optional(),
  sampleScope: z.enum(["bank", "card"]).optional(),
  sampleKind: z.enum(["RECEITA", "DESPESA"]).optional(),
});
const enabledInput = z.object({ id: idInput, enabled: z.boolean() });

export type ImportRuleInput = z.input<typeof ruleInput>;

type RuleErrorKey =
  | "invalidInput"
  | "limit"
  | "duplicate"
  | "notFound"
  | "category"
  | "merchant"
  | "tags"
  | "load"
  | "save"
  | "remove"
  | "preview";
type Result<T> = { ok: true; data: T } | { ok: false; error: string };

class RuleError extends Error {
  constructor(readonly key: RuleErrorKey) {
    super(key);
  }
}

function prismaCode(error: unknown) {
  return error && typeof error === "object" && "code" in error ? error.code : null;
}

async function ruleFailure(error: unknown, fallback: RuleErrorKey) {
  const code = prismaCode(error);
  const key =
    error instanceof RuleError ? error.key : code === "P2002" ? "duplicate" : code === "P2025" ? "notFound" : fallback;
  return { ok: false as const, error: (await getTranslations("importRules.errors"))(key) };
}

function ruleDraft(input: z.output<typeof ruleInput>) {
  const { id, scope, operator, pattern, enabled, description, categoryId, merchantId } = input;
  const tagIds = [...new Set(input.tagIds ?? [])];
  const normalizedPattern = normalizeText(pattern);
  if (
    normalizedPattern.replaceAll(" ", "").length < 2 ||
    (!description && !categoryId && !merchantId && !tagIds.length)
  ) {
    throw new RuleError("invalidInput");
  }
  return {
    id,
    data: {
      scope,
      operator,
      pattern,
      normalizedPattern,
      enabled,
      description: description || null,
      categoryId: categoryId ?? null,
      merchantId: merchantId ?? null,
    },
    tagIds,
  };
}

async function validateTargets(
  db: Prisma.TransactionClient,
  userId: string,
  draft: ReturnType<typeof ruleDraft>["data"],
  tagIds: string[],
) {
  const [category, merchant, tags] = await Promise.all([
    draft.categoryId
      ? db.category.findFirst({
          where: { id: draft.categoryId, userId },
          select: { id: true, name: true, kind: true },
        })
      : null,
    draft.merchantId
      ? db.merchant.findFirst({
          where: { id: draft.merchantId, ...visibleMerchants(userId) },
          select: { id: true, name: true },
        })
      : null,
    ownedTagIds(db, userId, tagIds, "tags", "tags").catch(() => {
      throw new RuleError("tags");
    }),
  ]);
  if (draft.categoryId && (!category || (draft.scope === "card" && category.kind !== "DESPESA")))
    throw new RuleError("category");
  if (draft.merchantId && !merchant) throw new RuleError("merchant");
  return { category, merchant, tags };
}

async function serializable<T>(work: (db: Prisma.TransactionClient) => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(work, { isolationLevel: "Serializable" });
    } catch (error) {
      if (attempt === 2 || prismaCode(error) !== "P2034") throw error;
    }
  }
}

export async function listImportRules() {
  const user = await requireUser();
  try {
    const [rules, categories, tagOptions] = await Promise.all([
      prisma.importRule.findMany({
        where: { userId: user.id },
        orderBy: [{ enabled: "desc" }, { createdAt: "desc" }, { id: "desc" }],
        select: importRuleSelect,
      }),
      prisma.category.findMany({
        where: { userId: user.id },
        orderBy: { name: "asc" },
        select: { id: true, name: true, kind: true },
      }),
      getTags(user.id),
    ]);
    const tags = tagOptions.map(({ id, name, hue }) => ({ id, name, hue }));
    return { ok: true as const, data: { rules: rules.map(importRuleDTO), categories, tags } };
  } catch (error) {
    return ruleFailure(error, "load");
  }
}

export async function saveImportRule(input: ImportRuleInput): Promise<Result<ImportRuleDTO>> {
  const user = await requireUser();
  const parsed = ruleInput.safeParse(input);
  if (!parsed.success) return ruleFailure(new RuleError("invalidInput"), "save");
  try {
    const { id, data, tagIds } = ruleDraft(parsed.data);
    const rule = await serializable(async (db) => {
      await validateTargets(db, user.id, data, tagIds);
      const tags = tagIds.map((tagId) => ({ id: tagId }));
      if (id) {
        return db.importRule.update({
          where: { id, userId: user.id },
          data: { ...data, tags: { set: tags } },
          select: importRuleSelect,
        });
      }

      if ((await db.importRule.count({ where: { userId: user.id } })) >= MAX_IMPORT_RULES) throw new RuleError("limit");
      return db.importRule.create({
        data: { userId: user.id, ...data, tags: { connect: tags } },
        select: importRuleSelect,
      });
    });
    revalidatePath("/import-rules");
    return { ok: true, data: importRuleDTO(rule) };
  } catch (error) {
    return ruleFailure(error, "save");
  }
}

export async function setImportRuleEnabled(input: z.input<typeof enabledInput>): Promise<Result<ImportRuleDTO>> {
  const user = await requireUser();
  const parsed = enabledInput.safeParse(input);
  if (!parsed.success) return ruleFailure(new RuleError("invalidInput"), "save");
  const { id, enabled } = parsed.data;
  const where = { id, userId: user.id };
  try {
    const rule = await serializable(async (db) => {
      if (enabled) {
        const existing = await db.importRule.findUnique({ where, select: importRuleSelect });
        if (!existing) throw new RuleError("notFound");
        const { description, categoryId, merchantId, tags } = importRuleDTO(existing);
        if (!description && !categoryId && !merchantId && !tags.length) throw new RuleError("invalidInput");
      }
      return db.importRule.update({ where, data: { enabled }, select: importRuleSelect });
    });
    revalidatePath("/import-rules");
    return { ok: true, data: importRuleDTO(rule) };
  } catch (error) {
    return ruleFailure(error, "save");
  }
}

export async function removeImportRule(id: string): Promise<Result<null>> {
  const user = await requireUser();
  const parsed = idInput.safeParse(id);
  if (!parsed.success) return ruleFailure(new RuleError("invalidInput"), "remove");
  try {
    await prisma.importRule.delete({ where: { id: parsed.data, userId: user.id } });
    revalidatePath("/import-rules");
    return { ok: true, data: null };
  } catch (error) {
    return ruleFailure(error, "remove");
  }
}

export async function previewImportRule(input: z.input<typeof previewInput>) {
  const user = await requireUser();
  const parsed = previewInput.safeParse(input);
  if (!parsed.success) return ruleFailure(new RuleError("invalidInput"), "preview");
  try {
    const { id, data, tagIds } = ruleDraft(parsed.data);
    const [targets, candidates, existing, duplicate] = await Promise.all([
      validateTargets(prisma, user.id, data, tagIds),
      loadImportRules(user.id),
      id ? prisma.importRule.findUnique({ where: { id, userId: user.id }, select: { id: true } }) : null,
      prisma.importRule.findUnique({
        where: {
          userId_scope_operator_normalizedPattern: {
            userId: user.id,
            scope: data.scope,
            operator: data.operator,
            normalizedPattern: data.normalizedPattern,
          },
        },
        select: { id: true },
      }),
    ]);
    if (id && !existing) throw new RuleError("notFound");
    if (duplicate && duplicate.id !== id) throw new RuleError("duplicate");
    const draft: ImportRule = {
      id: id ?? "preview",
      ...data,
      categoryKind: targets.category?.kind ?? null,
      categoryName: targets.category?.name ?? null,
      merchantName: targets.merchant?.name ?? null,
      tagIds,
      tags: targets.tags.length
        ? await prisma.tag.findMany({
            where: { id: { in: targets.tags }, userId: user.id },
            select: { id: true, name: true, hue: true },
          })
        : [],
    };
    const { sampleText, sampleScope, sampleKind } = parsed.data;
    const scope = sampleScope ?? (data.scope === "card" ? "card" : "bank");
    const sources = sampleText
      ? {
          rows: [
            {
              id: "preview",
              scope,
              kind: scope === "card" ? ("DESPESA" as const) : (sampleKind ?? "DESPESA"),
              origin: "sample" as const,
              date: null,
              amountCents: null,
              description: sampleText,
            },
          ],
          truncated: false,
        }
      : await readRulePreviewSources(user, data.scope);
    return { ok: true as const, data: summarizeImportRulePreview(candidates, draft, sources) };
  } catch (error) {
    return ruleFailure(error, "preview");
  }
}
