"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import type { SimulationKind } from "@/lib/simulations";

const KINDS: SimulationKind[] = ["juros", "financiamento", "reserva"];

export async function saveSimulation(kind: SimulationKind, name: string, params: Record<string, number>) {
  const user = await requireUser();
  if (!KINDS.includes(kind)) throw new Error("Tipo de simulação inválido.");
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 40) throw new Error("O nome deve ter entre 1 e 40 caracteres.");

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
