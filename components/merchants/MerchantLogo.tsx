import type { MerchantDTO } from "@/lib/merchants/types";

type LogoMerchant = Pick<MerchantDTO, "name" | "color" | "iconPath" | "imageUrl">;

function isLight(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
}

function hashHue(text: string) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

function initials(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function MerchantLogo({ merchant, size = 36 }: { merchant: LogoMerchant; size?: number }) {
  const dim = { width: size, height: size };
  if (merchant.imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={merchant.imageUrl}
        alt=""
        style={dim}
        className="flex-none rounded-full bg-surface-2 object-cover ring-1 ring-border/60"
      />
    );
  }
  const color = merchant.color ?? `oklch(0.62 0.15 ${hashHue(merchant.name)})`;
  const fg = merchant.color && isLight(merchant.color) ? "#111" : "#fff";
  return (
    <span
      aria-hidden="true"
      style={{ ...dim, background: color, color: fg }}
      className="flex flex-none items-center justify-center rounded-full font-semibold"
    >
      {merchant.iconPath ? (
        <svg viewBox="0 0 24 24" width={size * 0.5} height={size * 0.5} fill="currentColor">
          <path d={merchant.iconPath} />
        </svg>
      ) : (
        <span style={{ fontSize: Math.max(9, size * 0.36) }}>{initials(merchant.name)}</span>
      )}
    </span>
  );
}
