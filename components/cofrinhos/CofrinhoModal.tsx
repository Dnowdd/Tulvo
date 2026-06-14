"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BoxIcon, type BoxIconName } from "@/components/ui/BoxIcon";
import { Modal } from "@/components/ui/Modal";
import { archiveCofrinho, createCofrinho, updateCofrinho } from "@/lib/actions/cofrinhos";
import { COFRINHO_HUES, COFRINHO_ICONS, type CofrinhoDTO } from "@/lib/cofrinho-types";
import { hueColor, hueSoft } from "@/lib/colors";
import { btn, field, fieldLabel, inputWrap } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

interface CofrinhoModalProps {
  cofrinho: CofrinhoDTO | null;
  onClose: () => void;
}

export function CofrinhoModal({ cofrinho, onClose }: CofrinhoModalProps) {
  const router = useRouter();
  const [name, setName] = useState(cofrinho?.name ?? "");
  const [rule, setRule] = useState(cofrinho?.rule ?? "");
  const [target, setTarget] = useState(cofrinho?.target != null ? String(cofrinho.target) : "");
  const [icon, setIcon] = useState<BoxIconName>(cofrinho?.icon ?? "coin");
  const [hue, setHue] = useState(cofrinho?.hue ?? COFRINHO_HUES[0]);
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
    const targetVal = target.trim() ? Number(target.replace(",", ".")) || 0 : null;
    const data = { name, rule, icon, hue, target: targetVal };
    run(() => (cofrinho ? updateCofrinho(cofrinho.id, data) : createCofrinho(data)));
  };

  const handleArchive = () => {
    if (!cofrinho || pending) return;
    if (!window.confirm(`Arquivar o cofrinho "${cofrinho.name}"?`)) return;
    run(() => archiveCofrinho(cofrinho.id));
  };

  return (
    <Modal title={cofrinho ? "Editar cofrinho" : "Novo cofrinho"} onClose={onClose}>
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <div className={field}>
          <label className={fieldLabel} htmlFor="cofrinho-name"><span>Nome</span></label>
          <div className={inputWrap}>
            <input className={input} id="cofrinho-name" placeholder="Reserva de emergência" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className={field}>
            <label className={fieldLabel} htmlFor="cofrinho-target"><span>Meta (opcional)</span></label>
            <div className={inputWrap}>
              <span className="text-sm font-semibold text-faint">R$</span>
              <input className={`${input} tabular-nums`} id="cofrinho-target" type="number" step="0.01" min="0.01" placeholder="0,00" value={target} onChange={(e) => setTarget(e.target.value)} />
            </div>
          </div>
          <div className={field}>
            <label className={fieldLabel} htmlFor="cofrinho-rule"><span>Regra (opcional)</span></label>
            <div className={inputWrap}>
              <input className={input} id="cofrinho-rule" placeholder="R$ 800/mês" value={rule} onChange={(e) => setRule(e.target.value)} maxLength={60} />
            </div>
          </div>
        </div>

        <div className={field}>
          <span className={fieldLabel}><span>Ícone</span></span>
          <div className="flex gap-2.5">
            {COFRINHO_ICONS.map((option) => (
              <button
                key={option}
                type="button"
                className={`flex size-10 cursor-pointer items-center justify-center rounded-xl transition hover:scale-105 ${icon === option ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : ""}`}
                style={{ background: hueSoft(hue), color: hueColor(hue) }}
                onClick={() => setIcon(option)}
                title={option}
              >
                <BoxIcon name={option} size={20} />
              </button>
            ))}
          </div>
        </div>

        <div className={field}>
          <span className={fieldLabel}><span>Cor</span></span>
          <div className="flex gap-2.5">
            {COFRINHO_HUES.map((option) => (
              <button
                key={option}
                type="button"
                className={`size-7.5 cursor-pointer rounded-full transition hover:scale-110 ${hue === option ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : ""}`}
                style={{ background: hueColor(option) }}
                onClick={() => setHue(option)}
                title={`Cor ${option}`}
              />
            ))}
          </div>
        </div>

        {error && (
          <div className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] leading-[1.45] font-semibold text-neg" role="alert">
            {error}
          </div>
        )}

        <div className="mt-1.5 flex items-center gap-2.25">
          {cofrinho && (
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
            {pending && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
            {cofrinho ? "Salvar" : "Criar cofrinho"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
