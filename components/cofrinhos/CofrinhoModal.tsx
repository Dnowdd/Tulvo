"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BoxIcon, type BoxIconName } from "@/components/ui/BoxIcon";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { useToast } from "@/components/ui/ToastProvider";
import { archiveCofrinho, createCofrinho, updateCofrinho } from "@/lib/actions/cofrinhos";
import { COFRINHO_HUES, COFRINHO_ICONS, type CofrinhoDTO } from "@/lib/cofrinho-types";
import { hueColor, hueSoft } from "@/lib/colors";
import { btn, btnAccent } from "@/lib/ui";

const input =
  "h-10 w-full min-w-0 rounded-field border border-border bg-surface-2 px-3 text-sm text-text outline-none placeholder:text-faint focus:border-accent";
const iconLabels: Record<BoxIconName, string> = {
  coin: "Moeda",
  shield: "Proteção",
  plane: "Viagem",
  gift: "Presente",
};
const hueLabels = ["Violeta", "Azul", "Verde", "Roxo", "Laranja"];

interface CofrinhoModalProps {
  cofrinho: CofrinhoDTO | null;
  onClose: () => void;
}

export function CofrinhoModal({ cofrinho, onClose }: CofrinhoModalProps) {
  const router = useRouter();
  const toast = useToast();
  const inFlight = useRef(false);
  const [name, setName] = useState(cofrinho?.name ?? "");
  const [rule, setRule] = useState(cofrinho?.rule ?? "");
  const [target, setTarget] = useState(cofrinho?.target != null ? String(cofrinho.target) : "");
  const [icon, setIcon] = useState<BoxIconName>(cofrinho?.icon ?? "coin");
  const [hue, setHue] = useState(cofrinho?.hue ?? COFRINHO_HUES[0]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const run = async (action: () => Promise<void>, message: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setPending(true);
    try {
      await action();
      toast(message);
      router.refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Algo deu errado. Tente novamente.");
      setPending(false);
      inFlight.current = false;
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const targetVal = target.trim() ? Number(target) : null;
    if (!name.trim()) {
      setError("Informe o nome do cofrinho.");
      return;
    }
    if (targetVal != null && (!Number.isFinite(targetVal) || targetVal <= 0)) {
      setError("A meta deve ser maior que zero. Deixe em branco para não definir uma meta.");
      return;
    }
    const data = { name, rule, icon, hue, target: targetVal };
    void run(
      () => (cofrinho ? updateCofrinho(cofrinho.id, data) : createCofrinho(data)),
      cofrinho ? "Cofrinho atualizado." : "Cofrinho criado.",
    );
  };

  if (confirmArchive && cofrinho)
    return (
      <Modal
        key="cofrinho-archive"
        title="Arquivar cofrinho?"
        description={`“${cofrinho.name}” deixará de aparecer entre os cofrinhos ativos. O histórico será preservado.`}
        onClose={() => setConfirmArchive(false)}
        busy={pending}
        role="alertdialog"
      >
        <div className="mb-4 flex size-10 items-center justify-center rounded-xl bg-surface-2 text-muted">
          <Icon name="coin" size={20} />
        </div>
        {error && (
          <p className="mb-3 rounded-lg bg-neg-soft p-3 text-xs text-neg" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className={btn}
            data-autofocus
            disabled={pending}
            onClick={() => setConfirmArchive(false)}
          >
            Cancelar
          </button>
          <button
            type="button"
            className={`${btnAccent} disabled:opacity-60`}
            disabled={pending}
            onClick={() => void run(() => archiveCofrinho(cofrinho.id), "Cofrinho arquivado.")}
          >
            {pending ? "Arquivando…" : "Arquivar cofrinho"}
          </button>
        </div>
      </Modal>
    );

  return (
    <Modal key="cofrinho-form" title={cofrinho ? "Editar cofrinho" : "Novo cofrinho"} onClose={onClose} busy={pending}>
      <form className="flex flex-col gap-3 [&_div.h-11\.5]:h-10" onSubmit={handleSubmit}>
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3 disabled:opacity-70">
          <div className="flex items-center gap-3 rounded-xl bg-surface-2 p-3">
            <div
              className="flex size-10 items-center justify-center rounded-xl"
              style={{ background: hueSoft(hue), color: hueColor(hue) }}
            >
              <BoxIcon name={icon} size={21} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-text">{name.trim() || "Meu cofrinho"}</p>
              <p className="text-xs text-muted">
                {target && Number(target) > 0 ? "Uma reserva com objetivo" : "Seu dinheiro bem separado"}
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-[13px] font-semibold text-muted" htmlFor="cofrinho-name">
              Nome
            </label>
            <input
              className={input}
              data-autofocus
              id="cofrinho-name"
              placeholder="Reserva de emergência"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={60}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CurrencyInput
              id="cofrinho-target"
              label="Meta de valor (opcional)"
              value={target}
              onValueChange={setTarget}
            />
            <div className="flex flex-col gap-2">
              <label className="text-[13px] font-semibold text-muted" htmlFor="cofrinho-rule">
                Descrição (opcional)
              </label>
              <input
                className={input}
                id="cofrinho-rule"
                placeholder="Guardar R$ 800 por mês"
                value={rule}
                onChange={(event) => setRule(event.target.value)}
                maxLength={60}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="text-[13px] font-semibold text-muted">Ícone</p>
              <div className="flex gap-2">
                {COFRINHO_ICONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-label={iconLabels[option]}
                    aria-pressed={icon === option}
                    className={`flex size-9 cursor-pointer items-center justify-center rounded-lg transition ${icon === option ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "hover:opacity-75"}`}
                    style={{ background: hueSoft(hue), color: hueColor(hue) }}
                    onClick={() => setIcon(option)}
                    title={iconLabels[option]}
                  >
                    <BoxIcon name={option} size={18} />
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-[13px] font-semibold text-muted">Cor</p>
              <div className="flex h-9 items-center gap-2">
                {COFRINHO_HUES.map((option, index) => (
                  <button
                    key={option}
                    type="button"
                    aria-label={hueLabels[index]}
                    aria-pressed={hue === option}
                    className={`flex size-7 cursor-pointer items-center justify-center rounded-full text-white transition ${hue === option ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "hover:opacity-75"}`}
                    style={{ background: hueColor(option) }}
                    onClick={() => setHue(option)}
                    title={hueLabels[index]}
                  >
                    {hue === option && <Icon name="check" size={13} />}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-faint">
            A descrição é um lembrete pessoal. Os depósitos e rendimentos são registrados por você.
          </p>
        </fieldset>
        {error && (
          <p className="rounded-lg bg-neg-soft p-3 text-xs text-neg" role="alert">
            {error}
          </p>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {cofrinho && (
            <button
              type="button"
              className="mr-auto cursor-pointer px-1 text-xs font-medium text-muted transition hover:text-neg disabled:opacity-50"
              onClick={() => {
                setError(null);
                if (cofrinho.balance > 0) setError("Resgate todo o saldo antes de arquivar o cofrinho.");
                else setConfirmArchive(true);
              }}
              disabled={pending}
            >
              Arquivar
            </button>
          )}
          <div className="ml-auto flex gap-2">
            <button type="button" className={btn} onClick={onClose} disabled={pending}>
              Cancelar
            </button>
            <button type="submit" className={`${btnAccent} disabled:opacity-60`} disabled={pending}>
              {pending ? "Salvando…" : cofrinho ? "Salvar" : "Criar cofrinho"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
