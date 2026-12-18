import { normalizeText } from "@/lib/merchants/match";
import { TAGS_PER_ENTRY_MAX, type TagRef } from "@/lib/tag-math";

export type ImportRuleScope = "all" | "bank" | "card";
export type ImportRuleOperator = "exact" | "contains";
export type ImportRuleCategoryKind = "RECEITA" | "DESPESA";

export type ImportRule = {
  id: string;
  scope: ImportRuleScope;
  operator: ImportRuleOperator;
  pattern: string;
  normalizedPattern: string;
  enabled: boolean;
  description: string | null;
  categoryId: string | null;
  categoryKind: ImportRuleCategoryKind | null;
  categoryName?: string | null;
  merchantId: string | null;
  merchantName?: string | null;
  tagIds: string[];
  tags?: TagRef[];
};

export type ImportRuleMatchInput = {
  scope: Exclude<ImportRuleScope, "all">;
  description: string;
  detail?: string | null;
  kind: ImportRuleCategoryKind;
};

export type ImportRuleDefaults = { description?: string; categoryId?: string; merchantId?: string; tagIds?: string[] };

function priority(left: ImportRule, right?: ImportRule) {
  if (!right) return true;
  if (left.operator !== right.operator) return left.operator === "exact";
  if (left.scope !== right.scope) return left.scope !== "all";
  if (left.normalizedPattern.length !== right.normalizedPattern.length)
    return left.normalizedPattern.length > right.normalizedPattern.length;
  if (left.normalizedPattern !== right.normalizedPattern) return left.normalizedPattern < right.normalizedPattern;
  return left.id < right.id;
}

export function matchImportRules(rules: readonly ImportRule[], input: ImportRuleMatchInput): ImportRuleDefaults {
  if (!rules.length) return {};
  const description = normalizeText(input.description);
  const detail = input.detail ? normalizeText(input.detail) : "";
  const texts = detail ? [description, detail, `${description} ${detail}`.trim()] : [description];
  let merchant: ImportRule | undefined;
  let category: ImportRule | undefined;
  let renamed: ImportRule | undefined;
  const tagged: ImportRule[] = [];

  for (const rule of rules) {
    const { enabled, scope, normalizedPattern, operator } = rule;
    if (!enabled || (scope !== "all" && scope !== input.scope) || !normalizedPattern) continue;
    const matched = texts.some((text) =>
      operator === "exact" ? text === normalizedPattern : ` ${text} `.includes(` ${normalizedPattern} `),
    );
    if (!matched) continue;
    if (rule.merchantId && priority(rule, merchant)) merchant = rule;
    if (rule.categoryId && rule.categoryKind === input.kind && priority(rule, category)) category = rule;
    if (rule.description && priority(rule, renamed)) renamed = rule;
    if (rule.tagIds.length) tagged.push(rule);
  }

  const tagIds = [
    ...new Set(tagged.sort((left, right) => (priority(left, right) ? -1 : 1)).flatMap((rule) => rule.tagIds)),
  ].slice(0, TAGS_PER_ENTRY_MAX);

  return {
    ...(merchant?.merchantId ? { merchantId: merchant.merchantId } : {}),
    ...(category?.categoryId ? { categoryId: category.categoryId } : {}),
    ...(renamed?.description ? { description: renamed.description } : {}),
    ...(tagIds.length ? { tagIds } : {}),
  };
}
