import { APP_NAME } from "@/lib/brand";

export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <span
      className="relative flex flex-none items-center justify-center overflow-hidden rounded-[30%] bg-accent text-accent-text shadow-[0_6px_16px_-8px_var(--accent)]"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none">
        <path d="M5 7.5h14" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        <path
          d="M12 7.5v6.2c0 2 1.2 3.3 3.2 3.3 1.3 0 2.4-.6 3.3-1.6"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export function Logo({ size = 36, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <LogoMark size={size} />
      <span className="text-[19px] font-bold tracking-[-0.04em] text-text">{APP_NAME.toLowerCase()}</span>
    </span>
  );
}
