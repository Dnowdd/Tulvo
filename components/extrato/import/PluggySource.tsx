"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { DatePicker } from "@/components/ui/DatePicker";
import { Icon } from "@/components/ui/Icon";
import { fetchPluggyStatement, listPluggyAccounts, type PluggyAccountOption } from "@/lib/actions/pluggy";
import { isoDay, todayIso } from "@/lib/dates";
import { fmt } from "@/lib/format";
import { btn } from "@/lib/ui";
import { ImportError, ImportField, ImportSelect } from "./ImportFields";

const DAY_MS = 86_400_000;

function daysAgo(days: number) {
  return isoDay(new Date(Date.now() - days * DAY_MS));
}

export function PluggySource({
  ready,
  disabled,
  onFetched,
}: {
  ready: boolean;
  disabled: boolean;
  onFetched: (file: File) => void;
}) {
  const [accounts, setAccounts] = useState<PluggyAccountOption[] | null>(null);
  const [accountId, setAccountId] = useState("");
  const [from, setFrom] = useState(() => daysAgo(30));
  const [to, setTo] = useState(todayIso);
  const [loading, setLoading] = useState(false);
  const [found, setFound] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    void listPluggyAccounts().then((result) => {
      if (!active) return;
      if (!result.ok) return setError(result.error);
      setAccounts(result.data);
      if (result.data.length === 1) setAccountId(result.data[0].id);
    });
    return () => {
      active = false;
    };
  }, [ready]);

  if (!ready) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-card border border-border bg-surface-2 px-4 py-5">
        <p className="text-base leading-relaxed text-muted">
          Conecte o Meu Pluggy com o Client ID, o Client Secret e os IDs das suas conexões para buscar os lançamentos
          direto do banco.
        </p>
        <Link href="/conta" className={btn}>
          <Icon name="plug" size={15} /> Configurar em Minha conta
        </Link>
      </div>
    );
  }

  const fetchStatement = async () => {
    if (!accountId || loading) return;
    setLoading(true);
    setError(null);
    setFound(null);
    const result = await fetchPluggyStatement({ accountId, from, to });
    setLoading(false);
    if (!result.ok) return setError(result.error);
    if (!result.data.count) return setError("Nenhum lançamento confirmado nesse período.");
    setFound(result.data.count);
    onFetched(new File([result.data.csv], `meu-pluggy-${from}-a-${to}.csv`, { type: "text/csv" }));
  };

  const busy = disabled || loading;

  return (
    <div className="grid gap-4 rounded-card border border-border bg-surface-2 px-4 py-4.5">
      <ImportField label="Conta no banco">
        <ImportSelect
          value={accountId}
          onValueChange={(value) => {
            setAccountId(value);
            setFound(null);
          }}
          disabled={busy || !accounts}
          placeholder={accounts ? "Selecione a conta conectada" : "Carregando contas…"}
          options={(accounts ?? []).map((account) => ({
            value: account.id,
            label: `${account.name} · ${account.number} · ${fmt(account.balance)}`,
          }))}
        />
      </ImportField>
      <div className="grid gap-4 sm:grid-cols-2">
        <ImportField label="De">
          <DatePicker value={from} onChange={setFrom} max={to} min={daysAgo(365)} disabled={busy} />
        </ImportField>
        <ImportField label="Até">
          <DatePicker value={to} onChange={setTo} min={from} max={todayIso()} disabled={busy} />
        </ImportField>
      </div>
      {error && <ImportError>{error}</ImportError>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btn} onClick={fetchStatement} disabled={busy || !accountId}>
          <Icon name="refresh" size={15} />
          {loading ? "Buscando…" : found === null ? "Buscar lançamentos" : "Buscar de novo"}
        </button>
        {found !== null && (
          <p role="status" className="text-sm font-semibold text-pos">
            {found === 1 ? "1 lançamento pronto para conferir" : `${found} lançamentos prontos para conferir`}
          </p>
        )}
      </div>
    </div>
  );
}
