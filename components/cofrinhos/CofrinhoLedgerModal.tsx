"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { Icon } from "@/components/ui/Icon";
import { CofrinhoMovementEditModal } from "@/components/cofrinhos/CofrinhoMovementEditModal";
import { getCofrinhoMovementsAction } from "@/lib/actions/cofrinhos";
import type { CofrinhoMovementDTO } from "@/lib/cofrinho-types";
import { num } from "@/lib/ui";

interface CofrinhoLedgerModalProps {
  cofrinhoId: string;
  cofrinhoName: string;
  onClose: () => void;
}

export function CofrinhoLedgerModal({ cofrinhoId, cofrinhoName, onClose }: CofrinhoLedgerModalProps) {
  const [movements, setMovements] = useState<CofrinhoMovementDTO[] | null>(null);
  const [editing, setEditing] = useState<CofrinhoMovementDTO | null>(null);

  const load = async () => {
    const data = await getCofrinhoMovementsAction(cofrinhoId);
    setMovements(data);
  };

  useEffect(() => { load(); }, [cofrinhoId]);

  const handleEditClose = () => {
    setEditing(null);
    load();
  };

  return (
    <>
      <Modal title={`Extrato · ${cofrinhoName}`} onClose={onClose}>
        {movements === null ? (
          <div className="flex items-center justify-center py-10">
            <span className="size-5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
          </div>
        ) : movements.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-faint">Nenhum movimento registrado ainda.</p>
        ) : (
          <div className="flex flex-col">
            {movements.map((mov) => (
              <div
                key={mov.id}
                className="-mx-2 flex cursor-pointer items-center gap-3 rounded-field px-2 py-2.75 transition-colors hover:bg-surface-hover"
                onClick={() => setEditing(mov)}
              >
                <div
                  className={`flex size-8 shrink-0 items-center justify-center rounded-[9px] border border-border ${mov.kind === "GUARDAR" ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg"}`}
                >
                  <Icon name={mov.kind === "GUARDAR" ? "plus" : "arrow"} size={14} sw={2.1} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold text-text">
                    {mov.kind === "GUARDAR" ? "Guardado" : "Resgatado"}
                  </div>
                  <div className="text-[12px] text-faint">
                    {mov.dayLabel}{mov.accountName ? ` · ${mov.accountName}` : ""}
                  </div>
                </div>
                <span className={`${num} shrink-0`}>
                  <Money value={mov.kind === "GUARDAR" ? mov.amount : -mov.amount} size={14} weight={650} />
                </span>
                <span className="shrink-0 -rotate-90 text-faint">
                  <Icon name="chevron" size={13} sw={2} />
                </span>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {editing && (
        <CofrinhoMovementEditModal
          movement={editing}
          cofrinhoName={cofrinhoName}
          onClose={handleEditClose}
        />
      )}
    </>
  );
}
