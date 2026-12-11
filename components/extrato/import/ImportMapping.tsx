import type { CsvInspection, CsvMapping, CsvOptions } from "@/lib/statement-csv";
import { ImportField, ImportInput, ImportSelect } from "./ImportFields";

const delimiterOptions = [
  { value: ";", label: "Ponto e vírgula (;)" },
  { value: ",", label: "Vírgula (,)" },
  { value: "\t", label: "Tabulação" },
  { value: "|", label: "Barra vertical (|)" },
] as const;

const columnFields: { key: keyof CsvMapping; label: string }[] = [
  { key: "date", label: "Data" },
  { key: "description", label: "Descrição" },
  { key: "amount", label: "Valor com sinal" },
  { key: "debit", label: "Débito" },
  { key: "credit", label: "Crédito" },
  { key: "direction", label: "Indicador de débito ou crédito" },
  { key: "detail", label: "Detalhe" },
  { key: "balance", label: "Saldo após o lançamento" },
  { key: "externalId", label: "ID bancário da transação" },
  { key: "category", label: "Categoria ou etiqueta" },
];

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
  const mapping = { ...inspection.mapping, ...options.mapping };
  return (
    <details className="rounded-field border border-border">
      <summary className="cursor-pointer rounded-field px-3.5 py-3 text-sm font-bold text-text outline-none marker:text-accent-soft-text hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent">
        Mapear colunas do CSV
      </summary>
      <div className="grid gap-4 border-t border-border px-3.5 py-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <ImportField label="Separador">
            <ImportSelect
              value={inspection.delimiter}
              options={delimiterOptions}
              onValueChange={(value) => onStructure(value as CsvInspection["delimiter"])}
            />
          </ImportField>
          <ImportField label="Linha do cabeçalho">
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
          <ImportField label="Formato da data">
            <ImportSelect
              value={options.dateFormat ?? "auto"}
              options={[
                { value: "auto", label: "Detectar pelo CSV" },
                { value: "dmy", label: "Dia / mês / ano" },
                { value: "mdy", label: "Mês / dia / ano" },
                { value: "ymd", label: "Ano / mês / dia" },
              ]}
              onValueChange={(value) => onChange({ dateFormat: value as CsvOptions["dateFormat"] })}
            />
          </ImportField>
          <ImportField label="Separador decimal">
            <ImportSelect
              value={options.amountFormat ?? "auto"}
              options={[
                { value: "auto", label: "Detectar pelo CSV" },
                { value: "decimal-comma", label: "Vírgula (1.234,56)" },
                { value: "decimal-point", label: "Ponto (1,234.56)" },
              ]}
              onValueChange={(value) => onChange({ amountFormat: value as CsvOptions["amountFormat"] })}
            />
          </ImportField>
          <ImportField label="Ordem dos lançamentos">
            <ImportSelect
              value={options.order ?? "auto"}
              options={[
                { value: "auto", label: "Detectar pelo CSV" },
                { value: "oldest-first", label: "Mais antigos primeiro" },
                { value: "newest-first", label: "Mais recentes primeiro" },
              ]}
              onValueChange={(value) => onChange({ order: value as CsvOptions["order"] })}
            />
          </ImportField>
        </div>
        <div className="border-t border-border pt-3">
          <p className="mb-3 text-xs text-muted">
            Associe as colunas de data, descrição e valor. Se o CSV tiver colunas separadas para débito e crédito, deixe
            o valor com sinal sem coluna. Use o ID bancário se ele for o mesmo em diferentes exportações.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {columnFields.map(({ key, label }) => (
              <ImportField key={key} label={label}>
                <ImportSelect
                  value={String(mapping[key] ?? "")}
                  options={[
                    { value: "", label: "Sem coluna" },
                    ...inspection.headers.map((heading, index) => ({
                      value: String(index),
                      label: `${heading || "Coluna sem nome"} (${index + 1})`,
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
