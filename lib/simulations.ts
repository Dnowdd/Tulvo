import { prisma } from "@/lib/prisma";

export type SimulationKind = "juros" | "financiamento" | "reserva";

export interface SavedSimulationDTO {
  id: string;
  kind: SimulationKind;
  name: string;
  params: Record<string, number>;
}

export async function getSimulations(userId: string): Promise<SavedSimulationDTO[]> {
  const rows = await prisma.savedSimulation.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind as SimulationKind,
    name: row.name,
    params: (row.params ?? {}) as Record<string, number>,
  }));
}
