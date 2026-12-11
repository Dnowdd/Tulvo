import type { ReactElement, SVGAttributes } from "react";

export type BoxIconName = "shield" | "plane" | "gift" | "coin";

interface BoxIconProps {
  name: BoxIconName;
  size?: number;
  sw?: number;
}

export function BoxIcon({ name, size = 18, sw = 1.7 }: BoxIconProps) {
  const p: SVGAttributes<SVGGElement> = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: sw,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };
  const icons: Record<BoxIconName, ReactElement> = {
    shield: (
      <g {...p}>
        <path d="M10 2.5l6 2.2v4.6c0 4-2.6 6.6-6 8.2-3.4-1.6-6-4.2-6-8.2V4.7z" />
        <path d="M7.5 10l1.8 1.8L13 8" />
      </g>
    ),
    plane: (
      <g {...p}>
        <path d="M3 11l14-5-3.5 11-3-4-4.5-.5z" />
        <path d="M10.5 13l1 3" />
      </g>
    ),
    gift: (
      <g {...p}>
        <rect x="3.5" y="8" width="13" height="9" rx="1.6" />
        <path d="M2.5 8h15M10 8v9M10 8c-2.5 0-4-1-4-2.4S7.5 3.6 10 8zM10 8c2.5 0 4-1 4-2.4S12.5 3.6 10 8z" />
      </g>
    ),
    coin: (
      <g {...p}>
        <circle cx="10" cy="10" r="7" />
        <path d="M10 6.5v7M8.2 8h2.4a1.6 1.6 0 010 3.2H8.2" />
      </g>
    ),
  };
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" className="block shrink-0">
      {icons[name] ?? icons.coin}
    </svg>
  );
}
