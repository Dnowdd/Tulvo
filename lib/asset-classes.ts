import type { AssetClass } from "@/lib/generated/prisma/enums";

export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  RENDA_FIXA: "Renda fixa",
  RENDA_VARIAVEL: "Renda variável",
  FIIS: "Fundos imobiliários",
  CRIPTO: "Cripto",
  OUTROS: "Outros",
};

export const ASSET_CLASS_DONUT: Record<AssetClass, number> = {
  RENDA_FIXA: 0,
  RENDA_VARIAVEL: 2,
  FIIS: 3,
  CRIPTO: 4,
  OUTROS: 5,
};

export const ASSET_CLASS_ORDER: AssetClass[] = ["RENDA_FIXA", "RENDA_VARIAVEL", "FIIS", "CRIPTO", "OUTROS"];
