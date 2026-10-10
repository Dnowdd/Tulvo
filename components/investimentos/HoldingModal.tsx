"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { FieldSelect } from "@/components/ui/FieldSelect";
import { archiveHolding, createHolding, updateHolding } from "@/lib/actions/investments";
import { ASSET_CLASS_LABELS, ASSET_CLASS_ORDER } from "@/lib/asset-classes";
import { AssetClass } from "@/lib/generated/prisma/enums";
import type { HoldingDTO } from "@/lib/investments";
import { btn, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

interface HoldingModalProps {
  holding: HoldingDTO | null;
  onClose: () => void;
}

export function HoldingModal({ holding, onClose }: HoldingModalProps) {
  const router = useRouter();
  const [name, setName] = useState(holding?.name ?? "");
  const [assetClass, setAssetClass] = useState<AssetClass>(holding?.assetClass ?? "RENDA_FIXA");
  const [invested, setInvested] = useState("");
  const [currentValue, setCurrentValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setPending(true);
    try {
      await action();
      router.refresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo deu errado. Tente novamente.");
      setPending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    if (holding) {
      run(() => updateHolding(holding.id, name, assetClass));
    } else {
      const investedVal = Number(invested.replace(",", ".")) || 0;
      const currentVal = Number(currentValue.replace(",", ".")) || investedVal;
      run(() => createHolding({ name, assetClass, invested: investedVal, currentValue: currentVal }));
    }
  };

  const handleArchive = () => {
    if (!holding || pending) return;
    if (!window.confirm(`Arquivar o ativo "${holding.name}"? Ele some da carteira, mas o histórico fica guardado.`))
      return;
    run(() => archiveHolding(holding.id));
  };

  const assetClassOptions = ASSET_CLASS_ORDER.map((value) => ({ value, label: ASSET_CLASS_LABELS[value] }));

  return (
    <Modal title={holding ? "Editar ativo" : "Novo ativo"} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className={field}>
          <label className={fieldLabel} htmlFor="holding-name">
            <span>Nome do ativo</span>
          </label>
          <div className={inputWrap}>
            <input
              className={input}
              id="holding-name"
              placeholder="Tesouro Selic 2029"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={60}
            />
          </div>
        </div>

        <FieldSelect
          id="holding-class"
          label="Classe"
          value={assetClass}
          options={assetClassOptions}
          onChange={(v) => setAssetClass(v as AssetClass)}
          required
        />

        {!holding && (
          <div className="grid grid-cols-2 gap-3">
            <CurrencyInput
              id="holding-invested"
              label="Valor aplicado"
              value={invested}
              onValueChange={setInvested}
              min={0.01}
              required
            />
            <CurrencyInput
              id="holding-value"
              label="Valor atual"
              value={currentValue}
              onValueChange={setCurrentValue}
              placeholder="igual ao aplicado"
            />
          </div>
        )}

        {error && (
          <div
            className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg"
            role="alert"
          >
            {error}
          </div>
        )}

        <div className="mt-1.5 flex items-center gap-2.25">
          {holding && (
            <button type="button" className={`${btn} text-neg`} onClick={handleArchive} disabled={pending}>
              Arquivar
            </button>
          )}
          <div className="flex-1" />
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            Cancelar
          </button>
          <button
            type="submit"
            className="flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-accent px-4.5 text-[13.5px] font-semibold text-accent-text shadow-[0_1px_2px_rgba(20,30,60,0.12)] transition hover:brightness-[1.07] active:scale-[0.97] disabled:cursor-default disabled:opacity-65"
            disabled={pending}
          >
            {pending && (
              <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            {holding ? "Salvar" : "Adicionar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
