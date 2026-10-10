"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { Icon } from "@/components/ui/Icon";
import { CofrinhoMovementEditModal } from "@/components/cofrinhos/CofrinhoMovementEditModal";
import { getCofrinhoMovementsAction } from "@/lib/actions/cofrinhos";
import { COFRINHO_MOVEMENT_LABELS, cofrinhoMovementDelta, type CofrinhoMovementDTO } from "@/lib/cofrinho-types";
import { btn } from "@/lib/ui";

interface CofrinhoLedgerModalProps {
  cofrinhoId: string;
  cofrinhoName: string;
  currentBalance?: number;
  onClose: () => void;
}

type KindFilter = "ALL" | CofrinhoMovementDTO["kind"];
const filters: { value: KindFilter; label: string }[] = [
  { value: "ALL", label: "Tudo" },
  { value: "GUARDAR", label: "Depósitos" },
  { value: "RESGATAR", label: "Resgates" },
  { value: "RENDIMENTO", label: "Rendimentos" },
  { value: "AJUSTE", label: "Ajustes" },
];

export function CofrinhoLedgerModal({
  cofrinhoId,
  cofrinhoName,
  currentBalance = 0,
  onClose,
}: CofrinhoLedgerModalProps) {
  const [loadVersion, setLoadVersion] = useState(0);
  const [filter, setFilter] = useState<KindFilter>("ALL");
  const [result, setResult] = useState<{
    cofrinhoId: string;
    version: number;
    movements: CofrinhoMovementDTO[] | null;
    error: string | null;
  } | null>(null);
  const [editing, setEditing] = useState<CofrinhoMovementDTO | null>(null);
  const loaded = result?.cofrinhoId === cofrinhoId && result.version === loadVersion;
  const movements = loaded ? result.movements : null;
  const error = loaded ? result.error : null;

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const movements = await getCofrinhoMovementsAction(cofrinhoId);
        if (active) setResult({ cofrinhoId, version: loadVersion, movements, error: null });
      } catch (cause) {
        if (active)
          setResult({
            cofrinhoId,
            version: loadVersion,
            movements: null,
            error: cause instanceof Error ? cause.message : "Não foi possível carregar o extrato. Tente novamente.",
          });
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [cofrinhoId, loadVersion]);

  const visible = movements?.filter((movement) => filter === "ALL" || movement.kind === filter) ?? [];
  const recordedYield =
    movements
      ?.filter((movement) => movement.kind === "RENDIMENTO")
      .reduce((sum, movement) => sum + movement.amount, 0) ?? 0;
  const balance = movements?.[0]?.balanceAfter ?? currentBalance;

  return (
    <>
      <Modal
        title={`Extrato · ${cofrinhoName}`}
        description="Depósitos, resgates, rendimentos e ajustes da sua reserva."
        onClose={onClose}
        wide
      >
        {error ? (
          <div className="flex flex-col items-center gap-4 py-6">
            <p className="rounded-lg bg-neg-soft p-3 text-xs text-neg" role="alert">
              {error}
            </p>
            <button type="button" className={btn} onClick={() => setLoadVersion((version) => version + 1)}>
              Tentar novamente
            </button>
          </div>
        ) : movements === null ? (
          <div role="status" aria-label="Carregando extrato" className="space-y-3">
            <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
            {[1, 2, 3, 4].map((item) => (
              <div key={item} className="flex items-center gap-3 py-2">
                <div className="size-8 animate-pulse rounded-lg bg-surface-2" />
                <div className="h-9 flex-1 animate-pulse rounded-lg bg-surface-2" />
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 rounded-xl bg-surface-2 p-3">
              <div>
                <p className="mb-1 text-[11px] text-muted">Saldo atual</p>
                <Money value={balance} size={19} weight={700} />
              </div>
              <div className="border-l border-border pl-3">
                <p className="mb-1 text-[11px] text-muted">Rendimentos registrados</p>
                <Money value={recordedYield} size={19} weight={700} color="var(--pos)" />
              </div>
            </div>
            {movements.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-7 text-center">
                <div className="mb-1 flex size-10 items-center justify-center rounded-xl bg-surface-2 text-muted">
                  <Icon name="list" size={19} />
                </div>
                <p className="text-sm font-semibold text-text">Seu histórico começa aqui</p>
                <p className="max-w-75 text-xs leading-relaxed text-muted">
                  Ao guardar dinheiro ou registrar um rendimento, o movimento aparecerá neste extrato.
                </p>
              </div>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap gap-1" aria-label="Filtrar movimentos">
                  {filters.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      aria-pressed={filter === item.value}
                      onClick={() => setFilter(item.value)}
                      className={`h-8 cursor-pointer rounded-lg px-2.5 text-xs font-medium transition ${filter === item.value ? "bg-accent-soft text-accent-soft-text" : "text-muted hover:bg-surface-hover hover:text-text"}`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="mb-1 flex items-center justify-between border-b border-border pb-2 text-[10px] text-faint">
                  <span>
                    {visible.length} {visible.length === 1 ? "movimento" : "movimentos"}
                  </span>
                  <span>Valor / saldo após</span>
                </div>
                <div className="flex flex-col">
                  {visible.map((movement) => {
                    const dateLabel = `${movement.dayLabel} ${movement.date.slice(0, 4)}`;
                    const delta = cofrinhoMovementDelta(movement.kind, movement.amount);
                    const positive = delta >= 0;
                    const icon =
                      movement.kind === "RENDIMENTO"
                        ? "trend"
                        : movement.kind === "AJUSTE"
                          ? "edit"
                          : movement.kind === "GUARDAR"
                            ? "arrow-down"
                            : "arrow";
                    return (
                      <button
                        key={movement.id}
                        type="button"
                        onClick={() => setEditing(movement)}
                        aria-label={`${COFRINHO_MOVEMENT_LABELS[movement.kind]}, ${dateLabel}, ver movimento`}
                        className="-mx-1 flex cursor-pointer items-center gap-2.5 rounded-lg px-1 py-3 text-left transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        <span
                          className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${movement.kind === "AJUSTE" ? "bg-surface-2 text-muted" : positive ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg"}`}
                        >
                          <Icon name={icon} size={14} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-semibold text-text">
                            {COFRINHO_MOVEMENT_LABELS[movement.kind]}
                          </span>
                          <span className="block truncate text-[11px] text-faint">
                            {dateLabel}
                            {movement.accountName ? ` · ${movement.accountName}` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="flex items-center justify-end gap-0.5">
                            {positive && <span className="text-xs text-pos">+</span>}
                            <Money
                              value={delta}
                              size={13}
                              weight={650}
                              color={positive ? "var(--pos)" : "var(--neg)"}
                            />
                          </span>
                          <span className="mt-0.5 block">
                            <Money value={movement.balanceAfter} size={11} weight={500} color="var(--faint)" />
                          </span>
                        </span>
                        <span className="text-faint">
                          <Icon name="chevron" size={12} />
                        </span>
                      </button>
                    );
                  })}
                  {!visible.length && (
                    <p className="py-8 text-center text-xs text-muted">Nenhum movimento deste tipo.</p>
                  )}
                </div>
                <p className="mt-3 border-t border-border pt-3 text-[11px] leading-relaxed text-faint">
                  Toque em um movimento para ver os detalhes. Rendimentos e ajustes alteram apenas o saldo do cofrinho.
                </p>
              </>
            )}
          </>
        )}
      </Modal>
      {editing && (
        <CofrinhoMovementEditModal
          movement={editing}
          cofrinhoName={cofrinhoName}
          onClose={() => {
            setEditing(null);
            setLoadVersion((version) => version + 1);
          }}
        />
      )}
    </>
  );
}
