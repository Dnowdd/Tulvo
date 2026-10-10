"use client";

import { field, fieldLabel, inputWrap } from "@/lib/ui";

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

const rangeThumb =
  "[&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-surface [&::-webkit-slider-thumb]:bg-accent [&::-webkit-slider-thumb]:shadow-card [&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:cursor-pointer [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-surface [&::-moz-range-thumb]:bg-accent [&::-moz-range-thumb]:shadow-card";

export function NumberField({ label, value, onChange, min, max, step, prefix, suffix }: NumberFieldProps) {
  const fillPct = ((value - min) / (max - min)) * 100;
  return (
    <div className={field}>
      <div className={fieldLabel}>
        <span className="whitespace-nowrap">{label}</span>
        <span className="shrink-0 text-[13.5px] font-bold whitespace-nowrap text-accent-soft-text">
          {prefix || ""}
          {value.toLocaleString("pt-BR")}
          {suffix || ""}
        </span>
      </div>
      <div className={inputWrap}>
        {prefix && <span className="text-sm font-semibold text-faint">{prefix}</span>}
        <input
          className="min-w-0 flex-1 bg-transparent text-[15.5px] font-semibold text-text tabular-nums outline-none"
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || 0)))}
        />
        {suffix && <span className="text-sm font-semibold text-faint">{suffix}</span>}
      </div>
      <input
        className={`my-1.5 h-1.5 w-full cursor-pointer appearance-none rounded-[5px] outline-none ${rangeThumb}`}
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
