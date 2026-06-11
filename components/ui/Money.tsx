import { money2 } from "@/lib/format";

interface MoneyProps {
  value: number;
  size?: number;
  weight?: number;
  color?: string;
  display?: boolean;
  dimOpacity?: number;
}

export function Money({ value, size = 15, weight = 600, color = "var(--text)", display = false, dimOpacity = 0.5 }: MoneyProps) {
  const neg = value < 0;
  return (
    <span
      className="mf-num"
      style={{
        fontFamily: "var(--font-ui)",
        fontWeight: weight,
        fontSize: size,
        color,
        whiteSpace: "nowrap",
        letterSpacing: display ? "-0.025em" : "-0.01em",
      }}
    >
      {neg ? "−" : ""}
      <span style={{ opacity: dimOpacity, fontWeight: Math.max(500, weight - 100), marginRight: 1 }}>R$ </span>
      {money2(Math.abs(value))}
    </span>
  );
}
