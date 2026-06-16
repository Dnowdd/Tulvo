import type { BoxIconName } from "@/components/ui/BoxIcon";

export const CDI_ANNUAL = 0.1075;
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
}

export interface CofrinhosData {
  cofrinhos: CofrinhoDTO[];
  total: number;
  monthlyYield: number;
}

export interface CofrinhoMovementDTO {
  id: string;
  amount: number;
  date: string;
  dayLabel: string;
  kind: "GUARDAR" | "RESGATAR";
  transactionId: string | null;
  accountName: string | null;
}
