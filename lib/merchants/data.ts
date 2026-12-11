import "server-only";
import { getTranslations } from "next-intl/server";
import type { Prisma } from "@/lib/generated/prisma/client";
import { guessMerchant, type MerchantCandidate } from "@/lib/merchants/match";
import type { MerchantDTO } from "@/lib/merchants/types";
import { prisma } from "@/lib/prisma";

export const merchantSelect = {
  id: true,
  name: true,
  color: true,
  iconPath: true,
  imageType: true,
  userId: true,
  updatedAt: true,
} satisfies Prisma.MerchantSelect;

export type MerchantRow = Prisma.MerchantGetPayload<{ select: typeof merchantSelect }>;

export function toMerchantDTO(row: MerchantRow): MerchantDTO;
export function toMerchantDTO(row: MerchantRow | null | undefined): MerchantDTO | null;
export function toMerchantDTO(row: MerchantRow | null | undefined): MerchantDTO | null {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    iconPath: row.iconPath,
    imageUrl: row.imageType ? `/api/merchants/${row.id}/logo?v=${row.updatedAt.getTime()}` : null,
    custom: row.userId != null,
  };
}

export function visibleMerchants(userId: string): Prisma.MerchantWhereInput {
  return { OR: [{ userId: null }, { userId }] };
}

export async function loadMerchantCandidates(userId: string): Promise<MerchantCandidate[]> {
  const rows = await prisma.merchant.findMany({
    where: visibleMerchants(userId),
    select: { id: true, name: true, aliases: true, userId: true },
  });
  return rows
    .sort((a, b) => Number(b.userId != null) - Number(a.userId != null))
    .map((r) => ({ id: r.id, name: r.name, aliases: r.aliases.length ? r.aliases : [r.name] }));
}

export async function resolveMerchantId(
  tx: Prisma.TransactionClient,
  userId: string,
  merchantId: string | null | undefined,
  description: string,
  candidates?: MerchantCandidate[],
) {
  if (merchantId === null) return null;
  if (merchantId) {
    const found = await tx.merchant.findFirst({
      where: { id: merchantId, ...visibleMerchants(userId) },
      select: { id: true },
    });
    if (!found) throw new Error((await getTranslations("merchants.errors"))("notFound"));
    return found.id;
  }
  const list = candidates ?? (await loadMerchantCandidates(userId));
  return guessMerchant(description, list)?.id ?? null;
}

export async function listOwnMerchants(userId: string) {
  const rows = await prisma.merchant.findMany({
    where: { userId },
    orderBy: { name: "asc" },
    select: merchantSelect,
  });
  return rows.map((row) => toMerchantDTO(row));
}
