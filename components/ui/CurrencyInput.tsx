"use client";

import { NumericFormat } from "react-number-format";
import { field, fieldLabel, inputWrap } from "@/lib/ui";

const inputCls =
  "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium tabular-nums text-text outline-none placeholder:text-faint";

interface CurrencyInputProps {
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  min?: number;
  hint?: React.ReactNode;
  labelAside?: React.ReactNode;
}

export function CurrencyInput({
  id,
  label,
  value,
  onValueChange,
  placeholder = "0,00",
  required,
  min = 0,
  hint,
  labelAside,
}: CurrencyInputProps) {
  return (
    <div className={field}>
      {labelAside ? (
        <div className="flex items-center gap-1.5">
          <label className={fieldLabel} htmlFor={id}>
            <span>{label}</span>
          </label>
          {labelAside}
        </div>
      ) : (
        <label className={fieldLabel} htmlFor={id}>
          <span>{label}</span>
        </label>
      )}
      <div className={inputWrap}>
        <span className="text-sm font-semibold text-faint">R$</span>
        <NumericFormat
          className={inputCls}
          id={id}
          thousandSeparator="."
          decimalSeparator=","
          decimalScale={2}
          allowNegative={false}
          placeholder={placeholder}
          value={value}
          onValueChange={({ value: raw }) => onValueChange(raw)}
          required={required}
          isAllowed={min > 0 ? undefined : undefined}
          inputMode="decimal"
        />
      </div>
      {hint}
    </div>
  );
}
