export const hueColor = (hue: number) => `oklch(0.62 0.135 ${hue})`;

export const hueSoft = (hue: number) => `oklch(0.62 0.135 ${hue} / 0.14)`;

export const categoryDot: Record<string, string> = {
  Alimentação: "var(--donut-1)",
  Receita: "var(--pos)",
  Lazer: "var(--donut-3)",
  Transporte: "var(--donut-2)",
  Investimento: "var(--accent)",
  Saúde: "var(--donut-4)",
  Moradia: "var(--donut-0)",
  Outros: "var(--donut-5)",
  Cartões: "var(--faint)",
};
