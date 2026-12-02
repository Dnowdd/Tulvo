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
  accentHue: 256,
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

function donutColors(hue: number, mode: ThemeMode): string[] {
  const steps: [number, number][] =
    mode === "dark"
      ? [
          [0.74, 0.12],
          [0.67, 0.1],
          [0.59, 0.09],
          [0.51, 0.07],
          [0.44, 0.05],
          [0.38, 0.03],
        ]
      : [
          [0.55, 0.14],
          [0.63, 0.12],
          [0.71, 0.1],
          [0.79, 0.07],
          [0.85, 0.045],
          [0.9, 0.022],
        ];
  const hueShift = [0, -6, -11, -15, -18, -20];
  return steps.map(([l, c], i) => `oklch(${l} ${c} ${hue + hueShift[i]})`);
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
  donutColors(accentHue, mode).forEach((color, i) => {
    vars[`--donut-${i}`] = color;
  });

  if (mode === "dark") {
    return Object.assign(vars, {
      "--bg": "oklch(0.205 0.008 262)",
      "--panel": "oklch(0.183 0.008 262)",
      "--surface": "oklch(0.246 0.009 262)",
      "--surface-2": "oklch(0.223 0.009 262)",
      "--surface-hover": "oklch(0.285 0.011 262)",
      "--border": "oklch(0.318 0.011 263)",
      "--border-strong": "oklch(0.4 0.014 263)",
      "--text": "oklch(0.955 0.006 260)",
      "--muted": "oklch(0.72 0.014 260)",
      "--faint": "oklch(0.56 0.014 260)",
      "--accent": `oklch(0.7 0.13 ${accentHue})`,
      "--accent-text": `oklch(0.2 0.03 ${accentHue})`,
      "--accent-soft": `oklch(0.315 0.058 ${accentHue})`,
      "--accent-soft-text": `oklch(0.84 0.1 ${accentHue})`,
      "--pos": "oklch(0.79 0.13 158)",
      "--pos-soft": "oklch(0.31 0.055 160)",
      "--neg": "oklch(0.73 0.14 28)",
      "--neg-soft": "oklch(0.31 0.055 32)",
      "--warn": "oklch(0.83 0.14 78)",
      "--warn-soft": "oklch(0.32 0.06 75)",
      "--track": "oklch(0.3 0.009 262)",
      "--shadow": "0 1px 2px rgba(0,0,0,.32), 0 16px 40px -18px rgba(0,0,0,.6)",
      "--shadow-pop": "0 12px 36px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.04)",
      "--chart-fill-top": "0.30",
      "--chart-fill-bot": "0.02",
    });
  }

  return Object.assign(vars, {
    "--bg": "oklch(0.976 0.005 252)",
    "--panel": "oklch(0.986 0.004 252)",
    "--surface": "oklch(1 0 0)",
    "--surface-2": "oklch(0.972 0.005 252)",
    "--surface-hover": "oklch(0.962 0.008 252)",
    "--border": "oklch(0.925 0.007 255)",
    "--border-strong": "oklch(0.9 0.01 255)",
    "--text": "oklch(0.28 0.025 262)",
    "--muted": "oklch(0.53 0.02 260)",
    "--faint": "oklch(0.66 0.016 260)",
    "--accent": `oklch(0.55 0.14 ${accentHue})`,
    "--accent-text": "oklch(1 0 0)",
    "--accent-soft": `oklch(0.955 0.03 ${accentHue})`,
    "--accent-soft-text": `oklch(0.48 0.14 ${accentHue})`,
    "--pos": "oklch(0.56 0.13 158)",
    "--pos-soft": "oklch(0.95 0.045 160)",
    "--neg": "oklch(0.57 0.16 26)",
    "--neg-soft": "oklch(0.955 0.03 32)",
    "--warn": "oklch(0.55 0.13 65)",
    "--warn-soft": "oklch(0.96 0.05 85)",
    "--track": "oklch(0.93 0.006 255)",
    "--shadow": "0 1px 2px rgba(25,35,70,.04), 0 10px 26px -12px rgba(25,35,70,.13)",
    "--shadow-pop": "0 14px 40px rgba(25,35,70,.16), 0 0 0 1px rgba(25,35,70,.04)",
    "--chart-fill-top": "0.20",
    "--chart-fill-bot": "0",
  });
}
