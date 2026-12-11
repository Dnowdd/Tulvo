"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { loadMerchantCandidates, merchantSelect, toMerchantDTO, visibleMerchants } from "@/lib/merchants/data";
import { guessMerchant, searchMerchantRank } from "@/lib/merchants/match";
import {
  MERCHANT_IMAGE_MAX_BYTES,
  MERCHANT_IMAGE_TYPES,
  MERCHANT_PAGE_SIZE,
  type MerchantDTO,
  type MerchantPage,
} from "@/lib/merchants/types";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export async function searchMerchants(query: string, page = 0): Promise<MerchantPage> {
  const user = await requireUser();
  const q = query.trim().slice(0, 60);
  const rows = await prisma.merchant.findMany({
    where: visibleMerchants(user.id),
    select: { ...merchantSelect, aliases: true, _count: { select: { transactions: true, subscriptions: true } } },
  });
  const ranked = rows
    .map((row) => {
      const usage = row._count.transactions + row._count.subscriptions;
      const rank = q ? searchMerchantRank(q, { id: row.id, name: row.name, aliases: row.aliases }) : 1;
      return { row, rank, usage };
    })
    .filter((r) => r.rank > 0)
    .sort(
      (a, b) =>
        b.rank - a.rank ||
        Number(b.row.userId != null) - Number(a.row.userId != null) ||
        b.usage - a.usage ||
        a.row.name.localeCompare(b.row.name, "pt-BR"),
    );
  const start = Math.max(0, Math.floor(page)) * MERCHANT_PAGE_SIZE;
  const slice = ranked.slice(start, start + MERCHANT_PAGE_SIZE);
  return { items: slice.map((r) => toMerchantDTO(r.row)), hasMore: ranked.length > start + MERCHANT_PAGE_SIZE };
}

export async function suggestMerchant(description: string): Promise<MerchantDTO | null> {
  const user = await requireUser();
  const text = description.trim().slice(0, 120);
  if (text.length < 2) return null;
  const guess = guessMerchant(text, await loadMerchantCandidates(user.id));
  if (!guess) return null;
  return toMerchantDTO(await prisma.merchant.findUnique({ where: { id: guess.id }, select: merchantSelect }));
}

export interface MerchantInput {
  name: string;
  image?: string | null;
}

async function parseImage(dataUrl: string | null | undefined) {
  const t = await getTranslations("merchants.errors");
  if (dataUrl == null) return undefined;
  if (dataUrl === "") return null;
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match || !(MERCHANT_IMAGE_TYPES as readonly string[]).includes(match[1])) {
    throw new Error(t("invalidImageType"));
  }
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > MERCHANT_IMAGE_MAX_BYTES) throw new Error(t("imageTooBig"));
  return { bytes, type: match[1] };
}

async function parseName(value: string) {
  const name = value.trim().replace(/\s+/g, " ");
  if (!name || name.length > 60) throw new Error((await getTranslations("merchants.errors"))("invalidName"));
  return name;
}

export async function createMerchant(input: MerchantInput): Promise<MerchantDTO> {
  const user = await requireUser();
  const t = await getTranslations("merchants.errors");
  const name = await parseName(input.name);
  const image = await parseImage(input.image);
  const count = await prisma.merchant.count({ where: { userId: user.id } });
  if (count >= 500) throw new Error(t("limit"));
  const row = await prisma.merchant.create({
    data: {
      userId: user.id,
      name,
      aliases: [name],
      image: image ? new Uint8Array(image.bytes) : null,
      imageType: image ? image.type : null,
    },
    select: merchantSelect,
  });
  return toMerchantDTO(row);
}

export async function updateMerchant(id: string, input: MerchantInput): Promise<MerchantDTO> {
  const user = await requireUser();
  const t = await getTranslations("merchants.errors");
  const name = await parseName(input.name);
  const image = await parseImage(input.image);
  const own = await prisma.merchant.findFirst({ where: { id, userId: user.id }, select: { id: true } });
  if (!own) throw new Error(t("notOwner"));
  const row = await prisma.merchant.update({
    where: { id },
    data: {
      name,
      aliases: [name],
      ...(image === undefined
        ? {}
        : image === null
          ? { image: null, imageType: null }
          : { image: new Uint8Array(image.bytes), imageType: image.type }),
    },
    select: merchantSelect,
  });
  revalidatePath("/", "layout");
  return toMerchantDTO(row);
}

export async function deleteMerchant(id: string) {
  const user = await requireUser();
  const { count } = await prisma.merchant.deleteMany({ where: { id, userId: user.id } });
  if (count === 0) throw new Error((await getTranslations("merchants.errors"))("notFound"));
  revalidatePath("/", "layout");
}
