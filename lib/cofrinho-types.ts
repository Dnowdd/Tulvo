import type { BoxIconName } from "@/components/ui/BoxIcon";

export const COFRINHO_HUES = [256, 218, 158, 280, 28] as const;
export const COFRINHO_ICONS: BoxIconName[] = ["coin", "shield", "plane", "gift"];

export interface CofrinhoDTO {
  id: string;
  name: string;
  balance: number;
  target: number | null;
  rule: string | null;
  icon: BoxIconName;
  hue: number;
  pct: number | null;
  linkedGoal: string | null;
  grossBalance: number;
  recordedYield: number;
  movementCount: number;
}

export interface CofrinhosData {
  cofrinhos: CofrinhoDTO[];
  total: number;
  grossTotal: number;
  recordedYield: number;
}

export interface CofrinhoMovementDTO {
  id: string;
  amount: number;
  date: string;
  dayLabel: string;
  kind: CofrinhoMovementKind;
  balanceAfter: number;
  transactionId: string | null;
  accountName: string | null;
}

export type CofrinhoMovementKind = "GUARDAR" | "RESGATAR" | "RENDIMENTO" | "AJUSTE";

export const COFRINHO_MOVEMENT_LABELS: Record<CofrinhoMovementKind, string> = {
  GUARDAR: "Valor guardado",
  RESGATAR: "Resgate",
  RENDIMENTO: "Rendimento",
  AJUSTE: "Ajuste de saldo",
};

export function cofrinhoMovementDelta(kind: CofrinhoMovementKind, amount: number): number {
  return kind === "RESGATAR" ? -amount : amount;
}
