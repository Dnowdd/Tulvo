import { useTranslations } from "next-intl";
import type { CsvInspection, CsvMapping, CsvOptions } from "@/lib/statement-csv";
import { ImportField, ImportInput, ImportSelect } from "./ImportFields";

const delimiters = [
  { value: ";", key: "semicolon" },
  { value: ",", key: "comma" },
  { value: "\t", key: "tab" },
  { value: "|", key: "pipe" },
] as const;

const columnKeys = [
  "date",
  "description",
  "amount",
  "debit",
  "credit",
  "direction",
  "detail",
  "balance",
  "externalId",
  "category",
] as const satisfies readonly (keyof CsvMapping)[];

export function ImportMapping({
  options,
  inspection,
  onChange,
  onStructure,
}: {
  options: CsvOptions;
  inspection: CsvInspection;
  onChange: (changes: Partial<CsvOptions>) => void;
  onStructure: (delimiter: CsvInspection["delimiter"], headerRow?: number) => boolean;
}) {
  const t = useTranslations("statementImport.mapping");
  const mapping = { ...inspection.mapping, ...options.mapping };
  const delimiterOptions = delimiters.map(({ value, key }) => ({ value, label: t(`delimiters.${key}`) }));
  const detect = { value: "auto", label: t("detect") };
  return (
    <details className="rounded-field border border-border">
      <summary className="cursor-pointer rounded-field px-3.5 py-3 text-sm font-bold text-text outline-none marker:text-accent-soft-text hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent">
        {t("title")}
      </summary>
      <div className="grid gap-4 border-t border-border px-3.5 py-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <ImportField label={t("delimiter")}>
            <ImportSelect
              value={inspection.delimiter}
              options={delimiterOptions}
              onValueChange={(value) => onStructure(value as CsvInspection["delimiter"])}
            />
          </ImportField>
          <ImportField label={t("headerRow")}>
            <ImportInput
              key={inspection.delimiter + inspection.headerRow}
              type="number"
              min={1}
              defaultValue={inspection.headerRow}
              onBlur={(event) => {
                const value = event.currentTarget.valueAsNumber;
                const valid = Number.isSafeInteger(value) && value > 0;
                const changed = !inspection.headers.length || value !== inspection.headerRow;
                if (!valid || !changed || !onStructure(inspection.delimiter, value)) {
                  event.currentTarget.value = String(inspection.headerRow);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
            />
          </ImportField>
          <ImportField label={t("dateFormat")}>
            <ImportSelect
              value={options.dateFormat ?? "auto"}
              options={[
                detect,
                { value: "dmy", label: t("dateFormats.dmy") },
                { value: "mdy", label: t("dateFormats.mdy") },
                { value: "ymd", label: t("dateFormats.ymd") },
              ]}
              onValueChange={(value) => onChange({ dateFormat: value as CsvOptions["dateFormat"] })}
            />
          </ImportField>
          <ImportField label={t("decimalSeparator")}>
            <ImportSelect
              value={options.amountFormat ?? "auto"}
              options={[
                detect,
                { value: "decimal-comma", label: t("amountFormats.comma") },
                { value: "decimal-point", label: t("amountFormats.point") },
              ]}
              onValueChange={(value) => onChange({ amountFormat: value as CsvOptions["amountFormat"] })}
            />
          </ImportField>
          <ImportField label={t("order")}>
            <ImportSelect
              value={options.order ?? "auto"}
              options={[
                detect,
                { value: "oldest-first", label: t("orders.oldestFirst") },
                { value: "newest-first", label: t("orders.newestFirst") },
              ]}
              onValueChange={(value) => onChange({ order: value as CsvOptions["order"] })}
            />
          </ImportField>
        </div>
        <div className="border-t border-border pt-3">
          <p className="mb-3 text-xs text-muted">{t("help")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {columnKeys.map((key) => (
              <ImportField key={key} label={t(`columns.${key}`)}>
                <ImportSelect
                  value={String(mapping[key] ?? "")}
                  options={[
                    { value: "", label: t("noColumn") },
                    ...inspection.headers.map((heading, index) => ({
                      value: String(index),
                      label: `${heading || t("unnamedColumn")} (${index + 1})`,
                    })),
                  ]}
                  onValueChange={(value) =>
                    onChange({ mapping: { ...options.mapping, [key]: value === "" ? null : Number(value) } })
                  }
                />
              </ImportField>
            ))}
          </div>
        </div>
      </div>
    </details>
  );
}
