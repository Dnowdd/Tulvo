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
  accentHue: 218,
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
  suave: [18, 12],
  medio: [12, 8],
  reto: [6, 4],
};

const densities: Record<ThemeDensity, { pad: number; gap: number; rowpad: number }> = {
  confortavel: { pad: 22, gap: 18, rowpad: 8 },
  compacto: { pad: 16, gap: 13, rowpad: 5 },
};

const banknotes: [number, number, number][] = [
  [0.55, 0.11, 248],
  [0.7, 0.13, 72],
  [0.57, 0.13, 32],
  [0.53, 0.11, 302],
  [0.62, 0.075, 196],
  [0.8, 0.12, 96],
  [0.56, 0.06, 58],
];

function donutColors(mode: ThemeMode): string[] {
  return banknotes.map(([l, c, h]) =>
    mode === "dark" ? `oklch(${Math.min(0.86, l + 0.14)} ${c * 0.9} ${h})` : `oklch(${l} ${c} ${h})`,
  );
}

export function themeVars({ mode, accentHue, radius, density }: ThemeConfig): Record<string, string> {
  const [r, rs] = radii[radius];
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
      "--bg": "oklch(0.195 0.012 228)",
      "--panel": "oklch(0.175 0.012 228)",
      "--surface": "oklch(0.235 0.013 228)",
      "--surface-2": "oklch(0.213 0.013 228)",
      "--surface-hover": "oklch(0.275 0.015 228)",
      "--border": "oklch(0.31 0.015 228)",
      "--border-strong": "oklch(0.39 0.018 228)",
      "--text": "oklch(0.95 0.008 210)",
      "--muted": "oklch(0.73 0.016 215)",
      "--faint": "oklch(0.57 0.016 220)",
      "--accent": `oklch(0.8 0.08 ${accentHue - 14})`,
      "--accent-text": `oklch(0.2 0.035 ${accentHue})`,
      "--accent-soft": `oklch(0.31 0.045 ${accentHue})`,
      "--accent-soft-text": `oklch(0.86 0.07 ${accentHue - 14})`,
      "--gold": "oklch(0.82 0.12 78)",
      "--pos": "oklch(0.79 0.13 150)",
      "--pos-soft": "oklch(0.31 0.055 152)",
      "--neg": "oklch(0.74 0.14 27)",
      "--neg-soft": "oklch(0.31 0.055 30)",
      "--warn": "oklch(0.83 0.14 78)",
      "--warn-soft": "oklch(0.32 0.06 75)",
      "--track": "oklch(0.29 0.013 228)",
      "--shadow": "0 1px 2px rgba(0,0,0,.32), 0 16px 40px -18px rgba(0,0,0,.6)",
      "--shadow-pop": "0 12px 36px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.04)",
      "--chart-fill-top": "0.30",
      "--chart-fill-bot": "0.02",
    });
  }

  return Object.assign(vars, {
    "--bg": "oklch(0.97 0.006 205)",
    "--panel": "oklch(0.982 0.005 205)",
    "--surface": "oklch(0.995 0.002 205)",
    "--surface-2": "oklch(0.966 0.007 205)",
    "--surface-hover": "oklch(0.952 0.01 205)",
    "--border": "oklch(0.912 0.01 212)",
    "--border-strong": "oklch(0.86 0.014 212)",
    "--text": "oklch(0.25 0.03 232)",
    "--muted": "oklch(0.5 0.022 226)",
    "--faint": "oklch(0.64 0.016 224)",
    "--accent": `oklch(0.44 0.075 ${accentHue})`,
    "--accent-text": "oklch(0.99 0.004 205)",
    "--accent-soft": `oklch(0.945 0.024 ${accentHue - 12})`,
    "--accent-soft-text": `oklch(0.4 0.075 ${accentHue})`,
    "--gold": "oklch(0.72 0.13 72)",
    "--pos": "oklch(0.54 0.12 150)",
    "--pos-soft": "oklch(0.95 0.04 152)",
    "--neg": "oklch(0.56 0.16 27)",
    "--neg-soft": "oklch(0.955 0.03 30)",
    "--warn": "oklch(0.55 0.13 65)",
    "--warn-soft": "oklch(0.96 0.05 85)",
    "--track": "oklch(0.925 0.008 212)",
    "--shadow": "0 1px 2px rgba(20,40,55,.05), 0 10px 26px -14px rgba(20,40,55,.16)",
    "--shadow-pop": "0 14px 40px rgba(20,40,55,.16), 0 0 0 1px rgba(20,40,55,.05)",
    "--chart-fill-top": "0.18",
    "--chart-fill-bot": "0",
  });
}
