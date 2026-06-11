"use client";

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  prefix?: string;
  suffix?: string;
}

export function NumberField({ label, value, onChange, min, max, step, prefix, suffix }: NumberFieldProps) {
  const fillPct = ((value - min) / (max - min)) * 100;
  return (
    <div className="mf-field">
      <div className="mf-field-label">
        <span>{label}</span>
        <span className="mf-field-val">{prefix || ""}{value.toLocaleString("pt-BR")}{suffix || ""}</span>
      </div>
      <div className="mf-input">
        {prefix && <span className="pre">{prefix}</span>}
        <input
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || 0)))}
        />
        {suffix && <span className="pre">{suffix}</span>}
      </div>
      <input
        className="mf-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ background: `linear-gradient(to right, var(--accent) ${fillPct}%, var(--track) ${fillPct}%)` }}
      />
    </div>
  );
}
