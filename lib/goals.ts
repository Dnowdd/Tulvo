import { prisma } from "@/lib/prisma";

export interface GoalDTO {
  id: string;
  name: string;
  target: number;
  current: number;
  monthly: number;
  pct: number;
  monthsLeft: number | null;
  done: boolean;
  cofrinhos: GoalCofrinho[];
}

export interface GoalCofrinho {
  id: string;
  name: string;
  hue: number;
}

export interface GoalCofrinhoOption extends GoalCofrinho {
  balance: number;
  goalId: string | null;
}

export interface GoalsData {
  goals: GoalDTO[];
  totalCurrent: number;
  totalTarget: number;
  avgPct: number;
}

type GoalRow = {
  id: string;
  name: string;
  target: { toNumber(): number };
  current: { toNumber(): number };
  monthly: { toNumber(): number };
  cofrinhos: { id: string; name: string; hue: number; balance: { toNumber(): number } }[];
};

function toDTO(goal: GoalRow): GoalDTO {
  const target = goal.target.toNumber();
  const current = goal.cofrinhos.length
    ? Math.round(goal.cofrinhos.reduce((sum, cofrinho) => sum + cofrinho.balance.toNumber(), 0) * 100) / 100
    : goal.current.toNumber();
  const monthly = goal.monthly.toNumber();
  const pct = target > 0 ? Math.min((current / target) * 100, 100) : 0;
  const remaining = Math.max(target - current, 0);
  const done = remaining <= 0;

  return {
    id: goal.id,
    name: goal.name,
    target,
    current,
    monthly,
    pct,
    monthsLeft: done ? 0 : monthly > 0 ? Math.ceil(remaining / monthly) : null,
    done,
    cofrinhos: goal.cofrinhos.map(({ id, name, hue }) => ({ id, name, hue })),
  };
}

export async function getGoals(userId: string): Promise<GoalsData> {
  const rows = await prisma.goal.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    include: {
      cofrinhos: {
        where: { archivedAt: null },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, hue: true, balance: true },
      },
    },
  });

  const goals = rows.map(toDTO);
  const totalCurrent = goals.reduce((s, g) => s + g.current, 0);
  const totalTarget = goals.reduce((s, g) => s + g.target, 0);
  const avgPct = goals.length > 0 ? goals.reduce((s, g) => s + g.pct, 0) / goals.length : 0;

  return { goals, totalCurrent, totalTarget, avgPct };
}

export async function getGoalCofrinhoOptions(userId: string): Promise<GoalCofrinhoOption[]> {
  const rows = await prisma.cofrinho.findMany({
    where: { userId, archivedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, hue: true, balance: true, goalId: true },
  });
  return rows.map((row) => ({ ...row, balance: row.balance.toNumber() }));
}
