"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import type { SimulationKind } from "@/lib/simulations";

const KINDS: SimulationKind[] = ["juros", "financiamento", "reserva"];

export async function saveSimulation(kind: SimulationKind, name: string, params: Record<string, number>) {
  const user = await requireUser();
  const t = await getTranslations("calculators.errors");
  if (!KINDS.includes(kind)) throw new Error(t("invalidKind"));
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 40) throw new Error(t("invalidName"));

  const clean: Record<string, number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "number" && Number.isFinite(value)) clean[key] = value;
  }

  await prisma.savedSimulation.create({ data: { userId: user.id, kind, name: trimmed, params: clean } });
  revalidatePath("/calculadoras");
}

export async function deleteSimulation(id: string) {
  const user = await requireUser();
  await prisma.savedSimulation.delete({ where: { id, userId: user.id } });
  revalidatePath("/calculadoras");
}
