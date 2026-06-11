import { Money } from "@/components/ui/Money";

interface ResultStatProps {
  label: string;
  value: number;
  color?: string;
  big?: boolean;
}

export function ResultStat({ label, value, color = "var(--text)", big = false }: ResultStatProps) {
  return (
    <div>
      <div style={{ fontSize: 12, color: "var(--faint)", marginBottom: 5, fontWeight: 600, letterSpacing: ".03em", textTransform: "uppercase" }}>{label}</div>
      <Money value={value} size={big ? 30 : 18} weight={700} display dimOpacity={0.45} color={color} />
    </div>
  );
}
