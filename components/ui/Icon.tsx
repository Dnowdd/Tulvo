import type { ReactElement, SVGAttributes } from "react";

export type IconName =
  | "grid"
  | "wallet"
  | "card"
  | "list"
  | "trend"
  | "target"
  | "coin"
  | "calc"
  | "bars"
  | "search"
  | "bell"
  | "sun"
  | "moon"
  | "plus"
  | "chevron"
  | "gear"
  | "debt"
  | "arrow"
  | "calendar"
  | "close"
  | "edit"
  | "trash"
  | "copy"
  | "arrow-down"
  | "transfer"
  | "external"
  | "filter"
  | "tag"
  | "check"
  | "help"
  | "repeat"
  | "dots"
  | "sparkle"
  | "plug"
  | "send"
  | "refresh"
  | "gauge"
  | "camera"
  | "receipt"
  | "landmark"
  | "shield"
  | "key"
  | "device"
  | "phone"
  | "download"
  | "share";

interface IconProps {
  name: IconName;
  size?: number;
  sw?: number;
}

export function Icon({ name, size = 18, sw = 1.7 }: IconProps) {
  const p: SVGAttributes<SVGGElement> = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: sw,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };
  const icons: Record<IconName, ReactElement> = {
    edit: (
      <g {...p}>
        <path d="M12.5 3.5l4 4M3 17l4.5-1L17 6.5a1.4 1.4 0 000-2L15.5 3a1.4 1.4 0 00-2 0L4 12.5 3 17z" />
      </g>
    ),
    trash: (
      <g {...p}>
        <path d="M3.5 5.5h13M7 5.5v-2h6v2M5 5.5l1 11h8l1-11M8.5 8.5v5M11.5 8.5v5" />
      </g>
    ),
    copy: (
      <g {...p}>
        <rect x="7" y="7" width="10" height="10" rx="2" />
        <path d="M12.5 4V3.5A1.5 1.5 0 0011 2H3.5A1.5 1.5 0 002 3.5V11A1.5 1.5 0 003.5 12.5H4" />
      </g>
    ),
    download: (
      <g {...p}>
        <path d="M10 3v9.5M6 8.5l4 4 4-4M4 14.5v1A1.5 1.5 0 005.5 17h9a1.5 1.5 0 001.5-1.5v-1" />
      </g>
    ),
    share: (
      <g {...p}>
        <path d="M10 12.5V3M6.5 6.5L10 3l3.5 3.5M7 9H5.5A1.5 1.5 0 004 10.5v5A1.5 1.5 0 005.5 17h9a1.5 1.5 0 001.5-1.5v-5A1.5 1.5 0 0014.5 9H13" />
      </g>
    ),
    "arrow-down": (
      <g {...p}>
        <path d="M10 4.5v11M5.5 11l4.5 4.5 4.5-4.5" />
      </g>
    ),
    transfer: (
      <g {...p}>
        <path d="M3 6h14l-3-3M17 14H3l3 3" />
      </g>
    ),
    external: (
      <g {...p}>
        <path d="M11 3h6v6M17 3l-8 8M8 4H4a1 1 0 00-1 1v11a1 1 0 001 1h11a1 1 0 001-1v-4" />
      </g>
    ),
    filter: (
      <g {...p}>
        <path d="M3 5h14M5 10h10M8 15h4" />
      </g>
    ),
    tag: (
      <g {...p}>
        <path d="M3 3h6l8 8-6 6-8-8V3z" />
        <circle cx="6.5" cy="6.5" r=".8" />
      </g>
    ),
    check: (
      <g {...p}>
        <path d="M4 10l4 4 8-8" />
      </g>
    ),
    dots: (
      <g {...p}>
        <circle cx="4.5" cy="10" r="1.1" fill="currentColor" stroke="none" />
        <circle cx="10" cy="10" r="1.1" fill="currentColor" stroke="none" />
        <circle cx="15.5" cy="10" r="1.1" fill="currentColor" stroke="none" />
      </g>
    ),
    camera: (
      <g {...p}>
        <path d="M2.5 7A1.5 1.5 0 014 5.5h2.2L7.6 3.5h4.8l1.4 2H16A1.5 1.5 0 0117.5 7v8a1.5 1.5 0 01-1.5 1.5H4A1.5 1.5 0 012.5 15V7z" />
        <circle cx="10" cy="10.75" r="3" />
      </g>
    ),
    receipt: (
      <g {...p}>
        <path d="M4.5 2.5h11v15l-2.2-1.4-2.1 1.4-2.2-1.4-2.1 1.4-2.4-1.4V2.5z" />
        <path d="M7.5 6.5h5M7.5 9.5h5M7.5 12.5h3" />
      </g>
    ),
    shield: (
      <g {...p}>
        <path d="M10 2.5l6 2.2v4.6c0 3.9-2.6 6.9-6 8.2-3.4-1.3-6-4.3-6-8.2V4.7l6-2.2z" />
        <path d="M7.4 10l1.8 1.8 3.4-3.6" />
      </g>
    ),
    key: (
      <g {...p}>
        <circle cx="6.5" cy="13.5" r="3.5" />
        <path d="M9 11l7.5-7.5M14 6l2 2M12 8l1.5 1.5" />
      </g>
    ),
    device: (
      <g {...p}>
        <rect x="3.5" y="4" width="13" height="9" rx="1.5" />
        <path d="M1.5 16h17" />
      </g>
    ),
    phone: (
      <g {...p}>
        <rect x="5.5" y="2" width="9" height="16" rx="2" />
        <path d="M9 15h2" />
      </g>
    ),
    landmark: (
      <g {...p}>
        <path d="M2.5 7.5L10 3l7.5 4.5H2.5zM2.5 17h15M4 15V9.5M8 15V9.5M12 15V9.5M16 15V9.5" />
      </g>
    ),
    sparkle: (
      <g {...p}>
        <path d="M9 2.5l1.6 4.4L15 8.5l-4.4 1.6L9 14.5l-1.6-4.4L3 8.5l4.4-1.6L9 2.5z" />
        <path d="M15 13v4M13 15h4" />
      </g>
    ),
    plug: (
      <g {...p}>
        <path d="M7 2.5V6M13 2.5V6M5 6h10v3a5 5 0 01-10 0V6zM10 14v3.5" />
      </g>
    ),
    send: (
      <g {...p}>
        <path d="M3 10l14-6.5L12.5 17l-2.7-5.3L3 10z" />
        <path d="M9.8 11.7L17 3.5" />
      </g>
    ),
    refresh: (
      <g {...p}>
        <path d="M16.5 8.5A6.5 6.5 0 004.6 6M3.5 11.5A6.5 6.5 0 0015.4 14" />
        <path d="M4.5 2.5V6h3.5M15.5 17.5V14H12" />
      </g>
    ),
    gauge: (
      <g {...p}>
        <path d="M3.2 14.5a7.5 7.5 0 1113.6 0" />
        <path d="M10 12.5l3.2-4.2" />
        <circle cx="10" cy="12.5" r="1.2" fill="currentColor" stroke="none" />
      </g>
    ),
    repeat: (
      <g {...p}>
        <path d="M4 9V8a3 3 0 013-3h9l-2.5-2.5M16 11v1a3 3 0 01-3 3H4l2.5 2.5" />
      </g>
    ),
    help: (
      <g {...p}>
        <circle cx="10" cy="10" r="7.5" />
        <path d="M7.9 7.6a2.2 2.2 0 014.2.8c0 1.5-2.1 1.9-2.1 3.2" />
        <circle cx="10" cy="14.4" r=".55" fill="currentColor" />
      </g>
    ),
    grid: (
      <g {...p}>
        <rect x="2.5" y="2.5" width="6" height="6" rx="1.6" />
        <rect x="11.5" y="2.5" width="6" height="6" rx="1.6" />
        <rect x="2.5" y="11.5" width="6" height="6" rx="1.6" />
        <rect x="11.5" y="11.5" width="6" height="6" rx="1.6" />
      </g>
    ),
    wallet: (
      <g {...p}>
        <rect x="2.5" y="4.5" width="15" height="11" rx="2.4" />
        <path d="M2.5 8h15" />
        <circle cx="13.5" cy="11.7" r="0.9" fill="currentColor" stroke="none" />
      </g>
    ),
    card: (
      <g {...p}>
        <rect x="2.5" y="4" width="15" height="12" rx="2.2" />
        <path d="M2.5 8.2h15M5.5 12.5h3" />
      </g>
    ),
    list: (
      <g {...p}>
        <path d="M7 5h10M7 10h10M7 15h10" />
        <circle cx="3.3" cy="5" r="0.5" fill="currentColor" stroke="none" />
        <circle cx="3.3" cy="10" r="0.5" fill="currentColor" stroke="none" />
        <circle cx="3.3" cy="15" r="0.5" fill="currentColor" stroke="none" />
      </g>
    ),
    trend: (
      <g {...p}>
        <path d="M2.5 13.5l4.5-4.5 3.2 3.2L17 5.5" />
        <path d="M13 5.5h4v4" />
      </g>
    ),
    target: (
      <g {...p}>
        <circle cx="10" cy="10" r="7" />
        <circle cx="10" cy="10" r="2.6" />
      </g>
    ),
    coin: (
      <g {...p}>
        <circle cx="10" cy="10" r="7" />
        <path d="M10 6.5v7M8.2 8h2.4a1.6 1.6 0 010 3.2H8.2" />
      </g>
    ),
    calc: (
      <g {...p}>
        <rect x="3.5" y="2.5" width="13" height="15" rx="2.2" />
        <path d="M6.5 6h7" />
        <path d="M7 10.5h0M10 10.5h0M13 10.5h0M7 13.5h0M10 13.5h0M13 13.5h0" strokeWidth="2" />
      </g>
    ),
    bars: (
      <g {...p}>
        <path d="M4 16V9M10 16V4M16 16v-5" />
      </g>
    ),
    search: (
      <g {...p}>
        <circle cx="9" cy="9" r="6" />
        <path d="M13.5 13.5L17 17" />
      </g>
    ),
    bell: (
      <g {...p}>
        <path d="M6 9a4 4 0 018 0c0 3 1 4.5 1.5 5h-11C5 13.5 6 12 6 9z" />
        <path d="M8.5 16.5a1.6 1.6 0 003 0" />
      </g>
    ),
    sun: (
      <g {...p}>
        <circle cx="10" cy="10" r="3.4" />
        <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4" />
      </g>
    ),
    moon: (
      <g {...p}>
        <path d="M15.5 11.2A6 6 0 118.8 4.5a4.7 4.7 0 006.7 6.7z" />
      </g>
    ),
    plus: (
      <g {...p}>
        <path d="M10 4.5v11M4.5 10h11" />
      </g>
    ),
    chevron: (
      <g {...p}>
        <path d="M7.5 4l5 6-5 6" />
      </g>
    ),
    gear: (
      <g {...p}>
        <circle cx="10" cy="10" r="2.6" />
        <path d="M10 2.5v2.2M10 15.3v2.2M2.5 10h2.2M15.3 10h2.2M4.6 4.6l1.6 1.6M13.8 13.8l1.6 1.6M15.4 4.6l-1.6 1.6M6.2 13.8l-1.6 1.6" />
      </g>
    ),
    arrow: (
      <g {...p}>
        <path d="M10 15.5V4.5M5.5 9L10 4.5 14.5 9" />
      </g>
    ),
    debt: (
      <g {...p}>
        <path d="M3.5 7.5h11M11.5 4.5L14.5 7.5 11.5 10.5" />
        <path d="M16.5 12.5h-11M8.5 9.5L5.5 12.5 8.5 15.5" />
      </g>
    ),
    calendar: (
      <g {...p}>
        <rect x="3" y="4.5" width="14" height="12" rx="2" />
        <path d="M7 3v3M13 3v3M3 9h14" />
      </g>
    ),
    close: (
      <g {...p}>
        <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />
      </g>
    ),
  };
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 20 20" style={{ display: "block", flexShrink: 0 }}>
      {icons[name]}
    </svg>
  );
}
