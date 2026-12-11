import type { CategoryKind } from "./generated/prisma/enums";

export const DEFAULT_CATEGORIES: { name: string; kind: CategoryKind; hue: number }[] = [
  { name: "Receita", kind: "RECEITA", hue: 158 },
  { name: "Moradia", kind: "DESPESA", hue: 256 },
  { name: "Alimentação", kind: "DESPESA", hue: 28 },
  { name: "Transporte", kind: "DESPESA", hue: 218 },
  { name: "Lazer", kind: "DESPESA", hue: 280 },
  { name: "Saúde", kind: "DESPESA", hue: 340 },
  { name: "Investimento", kind: "DESPESA", hue: 200 },
  { name: "Outros", kind: "DESPESA", hue: 80 },
];
