import type { SummaryItem } from "@/components/recap/summary";

const WIDTH = 1080;
const HEIGHT = 1920;
const SKEW = Math.tan((-10 * Math.PI) / 180);

const WORDMARK_PATHS = [
  "M3 24H24",
  "M13 14v21.5c0 6.2 3.4 10 9 10 2.6 0 4.8-1.1 6.5-3.2",
  "M41 24v12c0 6 3.5 9.5 9 9.5c5.5 0 9-3.5 9-9.5V24",
  "M59 24v21.5",
  "M70 10v27c0 5.5 2.6 8.5 7 8.5",
  "M86 24L94.5 45.5L103 24",
];

export const SHARE_COLORS = {
  night: "oklch(0.2 0.075 282)",
  grape: "oklch(0.34 0.16 281)",
  violet: "oklch(0.52 0.23 280)",
  lilac: "oklch(0.8 0.1 287)",
  mist: "oklch(0.955 0.03 290)",
};

function drawWordmark(ctx: CanvasRenderingContext2D, x: number, y: number, height: number, color: string) {
  const scale = height / 48;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(6, -4);
  ctx.transform(1, 0, SKEW, 1, 0, 0);
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const d of WORDMARK_PATHS) ctx.stroke(new Path2D(d));
  ctx.beginPath();
  ctx.arc(124.75, 34.75, 10.75, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

function fontFamily() {
  const value = getComputedStyle(document.documentElement).getPropertyValue("--font-hanken").trim();
  return value ? `${value}, system-ui, sans-serif` : "system-ui, sans-serif";
}

export async function renderShareImage({
  year,
  title,
  items,
}: {
  year: number;
  title: string;
  items: SummaryItem[];
}): Promise<Blob> {
  const family = fontFamily();
  await Promise.all(
    ["800 100px", "700 100px", "600 100px"].map((weight) => document.fonts.load(`${weight} ${family}`).catch(() => [])),
  );
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");

  const base = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  base.addColorStop(0, SHARE_COLORS.night);
  base.addColorStop(1, SHARE_COLORS.grape);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const glow = ctx.createRadialGradient(WIDTH, HEIGHT * 0.95, 0, WIDTH, HEIGHT * 0.95, WIDTH * 1.1);
  glow.addColorStop(0, "oklch(0.52 0.23 280 / 0.85)");
  glow.addColorStop(1, "oklch(0.52 0.23 280 / 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  drawWordmark(ctx, 92, 120, 76, SHARE_COLORS.mist);

  ctx.save();
  ctx.translate(96, 800);
  ctx.transform(1, 0, SKEW, 1, 0, 0);
  ctx.fillStyle = SHARE_COLORS.mist;
  ctx.font = `800 380px ${family}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(String(year), -14, 0);
  ctx.restore();

  ctx.fillStyle = SHARE_COLORS.lilac;
  ctx.font = `700 60px ${family}`;
  ctx.fillText(fit(ctx, title, WIDTH - 192), 96, 910);

  const colWidth = (WIDTH - 192 - 48) / 2;
  const top = 1070;
  const rowHeight = 270;
  items.forEach((item, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = 96 + col * (colWidth + 48);
    const y = top + row * rowHeight;
    ctx.fillStyle = "oklch(1 0 0 / 0.18)";
    ctx.fillRect(x, y, colWidth, 3);
    ctx.fillStyle = SHARE_COLORS.lilac;
    ctx.font = `600 38px ${family}`;
    ctx.fillText(fit(ctx, item.label, colWidth), x, y + 72);
    ctx.fillStyle = SHARE_COLORS.mist;
    let size = 66;
    ctx.font = `800 ${size}px ${family}`;
    while (size > 44 && ctx.measureText(item.value).width > colWidth) {
      size -= 2;
      ctx.font = `800 ${size}px ${family}`;
    }
    ctx.fillText(fit(ctx, item.value, colWidth), x, y + 160);
  });

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("blob"))), "image/png");
  });
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${name}.png`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
