import { pct } from "@/lib/format";

interface DeltaProps {
  pct: number;
  soft?: boolean;
  invertColor?: boolean;
}

export function Delta({ pct: value, soft = true, invertColor = false }: DeltaProps) {
  const up = value >= 0;
  const good = invertColor ? !up : up;
  const color = good ? "var(--pos)" : "var(--neg)";
  const background = good ? "var(--pos-soft)" : "var(--neg-soft)";
  return (
    <span
      className="inline-flex items-center gap-0.75 rounded-[20px] text-[12.5px] font-semibold"
      style={{ color, background: soft ? background : "transparent", padding: soft ? "3px 8px 3px 6px" : 0 }}
    >
      <svg width="11" height="11" viewBox="0 0 11 11" style={{ transform: up ? "none" : "rotate(180deg)" }}>
        <path d="M5.5 2L9 7H2z" fill={color} />
      </svg>
      {pct(value).replace("-", "")}
    </span>
  );
}
