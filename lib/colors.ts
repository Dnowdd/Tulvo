export const hueColor = (hue: number) => `oklch(0.62 0.135 ${hue})`;

export const COLOR_CHOICES = [
  { hue: 158, key: "green" },
  { hue: 256, key: "violet" },
  { hue: 28, key: "orange" },
  { hue: 218, key: "blue" },
  { hue: 280, key: "purple" },
  { hue: 340, key: "pink" },
  { hue: 200, key: "cyan" },
  { hue: 80, key: "lime" },
  { hue: 12, key: "coral" },
] as const;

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
