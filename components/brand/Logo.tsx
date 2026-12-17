import { APP_NAME } from "@/lib/brand";

export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <span
      className="relative flex flex-none items-center justify-center overflow-hidden rounded-[30%] bg-accent text-accent-text shadow-[0_6px_16px_-8px_var(--accent)]"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
        <g transform="translate(9.7 2.2) skewX(-10)" stroke="currentColor" strokeWidth="6.5" strokeLinecap="round">
          <path d="M14 24h25" />
          <path d="M26 14v21.5c0 6.2 3.4 10 9 10 2.6 0 4.8-1.1 6.5-3.2" />
        </g>
      </svg>
    </span>
  );
}

export function Wordmark({ height = 24, className = "" }: { height?: number; className?: string }) {
  return (
    <svg
      width={(height * 142) / 48}
      height={height}
      viewBox="0 4 142 48"
      fill="none"
      role="img"
      aria-label={APP_NAME}
      className={`flex-none ${className}`}
    >
      <g
        transform="translate(6 0) skewX(-10)"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 24H24" />
        <path d="M13 14v21.5c0 6.2 3.4 10 9 10 2.6 0 4.8-1.1 6.5-3.2" />
        <path d="M41 24v12c0 6 3.5 9.5 9 9.5c5.5 0 9-3.5 9-9.5V24" />
        <path d="M59 24v21.5" />
        <path d="M70 10v27c0 5.5 2.6 8.5 7 8.5" />
        <path d="M86 24L94.5 45.5L103 24" />
        <circle cx="124.75" cy="34.75" r="10.75" />
      </g>
    </svg>
  );
}

export function Logo({ size = 36, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <LogoMark size={size} />
      <Wordmark height={Math.round(size * 0.66)} className="text-text" />
    </span>
  );
}
