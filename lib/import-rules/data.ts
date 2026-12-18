import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";
import { merchantSelect, toMerchantDTO } from "@/lib/merchants/data";
import { prisma } from "@/lib/prisma";
import type { ImportRule } from "./match";

export const MAX_IMPORT_RULES = 100;

export const importRuleSelect = {
  id: true,
  userId: true,
  scope: true,
  operator: true,
  pattern: true,
  normalizedPattern: true,
  enabled: true,
  description: true,
  category: { select: { id: true, userId: true, name: true, kind: true } },
  merchant: { select: merchantSelect },
  tags: { select: { id: true, userId: true, name: true, hue: true } },
} satisfies Prisma.ImportRuleSelect;

type ImportRuleRow = Prisma.ImportRuleGetPayload<{ select: typeof importRuleSelect }>;

function ownedTargets(rule: ImportRuleRow) {
  const tags = rule.tags
    .filter((tag) => tag.userId === rule.userId)
    .map(({ id, name, hue }) => ({ id, name, hue }))
    .sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
  return {
    tags,
    category: rule.category?.userId === rule.userId ? rule.category : null,
    merchant:
      rule.merchant && (rule.merchant.userId === null || rule.merchant.userId === rule.userId) ? rule.merchant : null,
  };
}

export function importRuleDTO(row: ImportRuleRow) {
  const { category, merchant, tags } = ownedTargets(row);
  return {
    id: row.id,
    scope: row.scope,
    operator: row.operator,
    pattern: row.pattern,
    enabled: row.enabled,
    description: row.description,
    categoryId: category?.id ?? null,
    category: category ? { id: category.id, name: category.name, kind: category.kind } : null,
    merchantId: merchant?.id ?? null,
    merchant: toMerchantDTO(merchant),
    tags,
  };
}

export type ImportRuleDTO = ReturnType<typeof importRuleDTO>;

export async function loadImportRules(
  userId: string,
  db: Pick<Prisma.TransactionClient, "importRule"> = prisma,
): Promise<ImportRule[]> {
  const rules = await db.importRule.findMany({
    where: { userId, enabled: true },
    orderBy: { id: "asc" },
    select: importRuleSelect,
  });
  return rules.map((row) => {
    const { category, merchant, tags } = ownedTargets(row);
    return {
      id: row.id,
      scope: row.scope,
      operator: row.operator,
      pattern: row.pattern,
      normalizedPattern: row.normalizedPattern,
      enabled: row.enabled,
      description: row.description,
      categoryId: category?.id ?? null,
      categoryKind: category?.kind ?? null,
      categoryName: category?.name ?? null,
      merchantId: merchant?.id ?? null,
      merchantName: merchant?.name ?? null,
      tagIds: tags.map(({ id }) => id),
      tags,
    };
  });
}
