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
      <div className="mb-1.25 text-[12.5px] font-semibold text-faint">{label}</div>
      <Money value={value} size={big ? 34 : 18} weight={big ? 450 : 550} display dimOpacity={0.45} color={color} />
    </div>
  );
}
