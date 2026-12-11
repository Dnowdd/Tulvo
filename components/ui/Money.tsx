import { money2 } from "@/lib/format";

interface MoneyProps {
  value: number;
  size?: number;
  weight?: number;
  color?: string;
  display?: boolean;
  dimOpacity?: number;
}

export function Money({
  value,
  size = 15,
  weight = 600,
  color = "var(--text)",
  display = false,
  dimOpacity = 0.5,
}: MoneyProps) {
  const neg = value < 0;
  return (
    <span
      className={`whitespace-nowrap tabular-nums ${display ? "font-display tracking-[-0.02em]" : "font-ui tracking-[-0.01em]"}`}
      style={{ fontWeight: weight, fontSize: size, color }}
    >
      {neg ? "−" : ""}
      <span className="mr-px" style={{ opacity: dimOpacity, fontWeight: Math.max(500, weight - 100) }}>
        R${" "}
      </span>
      {money2(Math.abs(value))}
    </span>
  );
}
