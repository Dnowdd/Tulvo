import type { AssetClass } from "@/lib/generated/prisma/enums";

export const ASSET_CLASS_DONUT: Record<AssetClass, number> = {
  RENDA_FIXA: 0,
  RENDA_VARIAVEL: 2,
  FIIS: 3,
  CRIPTO: 4,
  OUTROS: 5,
};

export const ASSET_CLASS_ORDER: AssetClass[] = ["RENDA_FIXA", "RENDA_VARIAVEL", "FIIS", "CRIPTO", "OUTROS"];
