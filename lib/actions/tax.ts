"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { defaultDeductibleMapping, formatTaxId, normalizeTaxId, type DeductibleMapping } from "@/lib/tax-math";

const MAX_TAX_IDS = 500;

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function expenseCategories(userId: string) {
  return prisma.category.findMany({ where: { userId, kind: "DESPESA" }, select: { id: true, name: true } });
}

export async function saveTaxCategories(input: DeductibleMapping): Promise<Result<null>> {
  const user = await requireUser();
  const t = await getTranslations("tax.errors");
  if (!Array.isArray(input?.health) || !Array.isArray(input?.education)) {
    return { ok: false, error: t("invalidMapping") };
  }
  const known = new Set((await expenseCategories(user.id)).map((category) => category.id));
  const health = [...new Set(input.health)].filter((id) => typeof id === "string" && known.has(id));
  const education = [...new Set(input.education)].filter(
    (id) => typeof id === "string" && known.has(id) && !health.includes(id),
  );
  await prisma.taxSettings.upsert({
    where: { userId: user.id },
    create: { userId: user.id, healthCategoryIds: health, educationCategoryIds: education },
    update: { healthCategoryIds: health, educationCategoryIds: education },
  });
  revalidatePath("/imposto-de-renda");
  return { ok: true, data: null };
}

export async function saveProviderTaxId(key: string, value: string): Promise<Result<string>> {
  const user = await requireUser();
  const t = await getTranslations("tax.errors");
  if (typeof key !== "string" || !/^[md]:.{1,200}$/.test(key) || typeof value !== "string") {
    return { ok: false, error: t("invalidTaxId") };
  }
  const digits = normalizeTaxId(value);
  if (digits == null) return { ok: false, error: t("invalidTaxId") };

  const settings = await prisma.taxSettings.findUnique({ where: { userId: user.id } });
  const current =
    settings?.providerTaxIds && typeof settings.providerTaxIds === "object" && !Array.isArray(settings.providerTaxIds)
      ? { ...(settings.providerTaxIds as Record<string, string>) }
      : {};
  if (digits) current[key] = digits;
  else delete current[key];
  if (Object.keys(current).length > MAX_TAX_IDS) return { ok: false, error: t("tooMany") };
  const providerTaxIds = current as Prisma.InputJsonObject;

  if (settings) {
    await prisma.taxSettings.update({ where: { userId: user.id }, data: { providerTaxIds } });
  } else {
    const defaults = defaultDeductibleMapping(await expenseCategories(user.id));
    await prisma.taxSettings.create({
      data: {
        userId: user.id,
        healthCategoryIds: defaults.health,
        educationCategoryIds: defaults.education,
        providerTaxIds,
      },
    });
  }
  revalidatePath("/imposto-de-renda");
  return { ok: true, data: digits ? formatTaxId(digits) : "" };
}
