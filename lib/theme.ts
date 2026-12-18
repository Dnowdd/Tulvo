export type ThemeMode = "light" | "dark";
export type ThemeRadius = "suave" | "medio" | "reto";
export type ThemeDensity = "confortavel" | "compacto";

export interface ThemeConfig {
  mode: ThemeMode;
  accentHue: number;
  radius: ThemeRadius;
  density: ThemeDensity;
}

export const defaultTheme: ThemeConfig = {
  mode: "light",
  accentHue: 280,
  radius: "suave",
  density: "confortavel",
};

export const accents = [
  { key: "azul", label: "Azul", hue: 256 },
  { key: "petroleo", label: "Petróleo", hue: 218 },
  { key: "indigo", label: "Índigo", hue: 280 },
  { key: "verde", label: "Verde", hue: 158 },
] as const;

const radii: Record<ThemeRadius, [number, number]> = {
  suave: [26, 16],
  medio: [12, 8],
  reto: [6, 4],
};

const densities: Record<ThemeDensity, { pad: number; gap: number; rowpad: number }> = {
  confortavel: { pad: 22, gap: 16, rowpad: 8 },
  compacto: { pad: 16, gap: 13, rowpad: 5 },
};

const banknotes: [number, number, number][] = [
  [0.56, 0.22, 282],
  [0.7, 0.17, 48],
  [0.82, 0.15, 92],
  [0.64, 0.15, 245],
  [0.68, 0.15, 158],
  [0.66, 0.18, 352],
  [0.6, 0.02, 265],
];

function donutColors(mode: ThemeMode): string[] {
  return banknotes.map(([l, c, h]) =>
    mode === "dark" ? `oklch(${Math.min(0.86, l + 0.14)} ${c * 0.9} ${h})` : `oklch(${l} ${c} ${h})`,
  );
}

const fillLightness: Record<number, number> = { 256: 0.55, 218: 0.495, 280: 0.54, 158: 0.495 };

export function themeVars({ mode, accentHue, radius, density }: ThemeConfig): Record<string, string> {
  const [r, rs] = radii[radius];
  const fillL = fillLightness[accentHue] ?? 0.5;
  const d = densities[density];
  const vars: Record<string, string> = {
    "--radius": `${r}px`,
    "--radius-sm": `${rs}px`,
    "--pad": `${d.pad}px`,
    "--gap": `${d.gap}px`,
    "--rowpad": `${d.rowpad}px`,
  };
  donutColors(mode).forEach((color, i) => {
    vars[`--donut-${i}`] = color;
  });

  if (mode === "dark") {
    return Object.assign(vars, {
      "--bg": "oklch(0.145 0.006 265)",
      "--panel": "oklch(0.18 0.007 265)",
      "--surface": "oklch(0.195 0.008 265)",
      "--surface-2": "oklch(0.235 0.009 265)",
      "--surface-hover": "oklch(0.265 0.01 265)",
      "--border": "oklch(0.27 0.009 265)",
      "--border-strong": "oklch(0.35 0.012 265)",
      "--text": "oklch(0.965 0.003 265)",
      "--muted": "oklch(0.74 0.01 265)",
      "--faint": "oklch(0.58 0.012 265)",
      "--ink": `oklch(${fillL} 0.19 ${accentHue + 2})`,
      "--ink-text": "oklch(0.99 0 0)",
      "--series": `oklch(0.8 0.08 ${accentHue + 5})`,
      "--accent": `oklch(${fillL} 0.19 ${accentHue + 2})`,
      "--accent-fg": `oklch(0.76 0.15 ${accentHue + 2})`,
      "--accent-text": "oklch(0.99 0 0)",
      "--accent-strong": `oklch(0.45 0.2 ${accentHue})`,
      "--accent-soft": `oklch(0.3 0.08 ${accentHue + 2})`,
      "--accent-soft-text": `oklch(0.84 0.1 ${accentHue + 5})`,
      "--gold": "oklch(0.84 0.14 80)",
      "--pos": "oklch(0.78 0.16 152)",
      "--pos-soft": "oklch(0.3 0.06 152)",
      "--neg": "oklch(0.72 0.17 32)",
      "--neg-soft": "oklch(0.3 0.07 32)",
      "--warn": "oklch(0.84 0.15 80)",
      "--warn-soft": "oklch(0.32 0.07 75)",
      "--track": "oklch(0.26 0.009 265)",
      "--hatch": "oklch(0.32 0.01 265)",
      "--shadow": "0 1px 1px rgba(0,0,0,.25), 0 10px 30px -16px rgba(0,0,0,.6)",
      "--shadow-pop": "0 24px 60px -12px rgba(0,0,0,.65), 0 0 0 1px rgba(255,255,255,.05)",
      "--chart-fill-top": "0.32",
      "--chart-fill-bot": "0",
    });
  }

  return Object.assign(vars, {
    "--bg": "oklch(0.955 0.005 265)",
    "--panel": "oklch(0.995 0.001 265)",
    "--surface": "oklch(1 0 0)",
    "--surface-2": "oklch(0.97 0.004 265)",
    "--surface-hover": "oklch(0.95 0.006 265)",
    "--border": "oklch(0.928 0.005 265)",
    "--border-strong": "oklch(0.87 0.008 265)",
    "--text": "oklch(0.2 0.012 265)",
    "--muted": "oklch(0.47 0.014 265)",
    "--faint": "oklch(0.62 0.012 265)",
    "--ink": `oklch(${fillL} 0.23 ${accentHue})`,
    "--ink-text": "oklch(0.99 0 0)",
    "--series": `oklch(0.79 0.1 ${accentHue + 5})`,
    "--accent": `oklch(${fillL} 0.23 ${accentHue})`,
    "--accent-fg": `oklch(${fillL} 0.23 ${accentHue})`,
    "--accent-text": "oklch(0.99 0 0)",
    "--accent-strong": `oklch(0.42 0.21 ${accentHue})`,
    "--accent-soft": `oklch(0.95 0.035 ${accentHue + 5})`,
    "--accent-soft-text": `oklch(0.46 0.2 ${accentHue})`,
    "--gold": "oklch(0.78 0.15 75)",
    "--pos": "oklch(0.58 0.15 152)",
    "--pos-soft": "oklch(0.95 0.05 152)",
    "--neg": "oklch(0.6 0.2 30)",
    "--neg-soft": "oklch(0.955 0.03 30)",
    "--warn": "oklch(0.6 0.14 65)",
    "--warn-soft": "oklch(0.96 0.05 85)",
    "--track": "oklch(0.945 0.005 265)",
    "--hatch": "oklch(0.88 0.008 265)",
    "--shadow": "0 1px 2px rgba(16,18,30,.04), 0 10px 28px -16px rgba(16,18,30,.12)",
    "--shadow-pop": "0 24px 60px -18px rgba(16,18,30,.28), 0 0 0 1px rgba(16,18,30,.05)",
    "--chart-fill-top": "0.2",
    "--chart-fill-bot": "0",
  });
}
