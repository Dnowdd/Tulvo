"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AiSettingsForm } from "@/components/ai/AiSettingsForm";
import { MerchantManager } from "@/components/merchants/MerchantManager";
import { PluggySettingsForm } from "@/components/pluggy/PluggySettingsForm";
import { translateAuthError } from "@/components/auth/AuthView";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/ToastProvider";
import type { AiStatus } from "@/lib/ai/models";
import type { MerchantDTO } from "@/lib/merchants/types";
import type { PluggyStatus } from "@/lib/pluggy/config";
import { authClient } from "@/lib/auth-client";
import { btn, btnAccent, card, field, fieldLabel, inputWrap, page } from "@/lib/ui";

const input = "min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-text outline-none placeholder:text-faint";

function Section({
  title,
  description,
  children,
  danger,
}: {
  title: string;
  description: string;
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <section className={`${card} gap-5 ${danger ? "border-neg/30" : ""} md:flex-row md:gap-10`}>
      <div className="md:w-64 md:shrink-0">
        <h2 className={`text-base font-bold ${danger ? "text-neg" : "text-text"}`}>{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  );
}

function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-field bg-neg-soft px-3.25 py-2.75 text-[13px] font-semibold text-neg">
      {children}
    </div>
  );
}

function Spinner() {
  return <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />;
}

function ProfileForm({ name: initialName, email }: { name: string; email: string }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(initialName);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = name.trim();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    if (trimmed.length < 2) return setError("O nome precisa ter pelo menos 2 letras.");
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.updateUser({ name: trimmed });
    setPending(false);
    if (authError) return setError(translateAuthError(authError));
    toast("Nome atualizado.");
    router.refresh();
  };

  return (
    <form className="flex max-w-md flex-col gap-4" onSubmit={submit}>
      <div className={field}>
        <label className={fieldLabel} htmlFor="profile-name">
          Nome
        </label>
        <div className={inputWrap}>
          <input
            id="profile-name"
            className={input}
            value={name}
            maxLength={80}
            autoComplete="name"
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </div>
      <div className={field}>
        <span className={fieldLabel}>E-mail</span>
        <div className={`${inputWrap} text-[14.5px] font-medium text-muted`}>{email}</div>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div>
        <button className={btnAccent} type="submit" disabled={pending || trimmed === initialName}>
          {pending && <Spinner />}
          Salvar
        </button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setError(null);
    if (next.length < 8) return setError("A nova senha precisa ter pelo menos 8 caracteres.");
    if (next !== confirm) return setError("As senhas não coincidem.");
    setPending(true);
    const { error: authError } = await authClient.changePassword({
      currentPassword: current,
      newPassword: next,
      revokeOtherSessions: true,
    });
    setPending(false);
    if (authError) {
      return setError(
        authError.code === "INVALID_PASSWORD" ? "A senha atual está incorreta." : translateAuthError(authError),
      );
    }
    setCurrent("");
    setNext("");
    setConfirm("");
    toast("Senha alterada. Encerramos as sessões em outros aparelhos.");
  };

  const fields = [
    { id: "current-password", label: "Senha atual", value: current, set: setCurrent, auto: "current-password" },
    { id: "new-password", label: "Nova senha", value: next, set: setNext, auto: "new-password" },
    { id: "confirm-password", label: "Confirme a nova senha", value: confirm, set: setConfirm, auto: "new-password" },
  ];

  return (
    <form className="flex max-w-md flex-col gap-4" onSubmit={submit}>
      {fields.map((item) => (
        <div key={item.id} className={field}>
          <label className={fieldLabel} htmlFor={item.id}>
            {item.label}
          </label>
          <div className={inputWrap}>
            <input
              id={item.id}
              type="password"
              className={input}
              required
              maxLength={128}
              autoComplete={item.auto}
              value={item.value}
              onChange={(event) => item.set(event.target.value)}
            />
          </div>
        </div>
      ))}
      {error && <ErrorBox>{error}</ErrorBox>}
      <div>
        <button className={btnAccent} type="submit" disabled={pending}>
          {pending && <Spinner />}
          Alterar senha
        </button>
      </div>
    </form>
  );
}

function DeleteAccountModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = confirmation.trim().toUpperCase() === "EXCLUIR" && password.length > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending || !ready) return;
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.deleteUser({ password });
    if (authError) {
      setPending(false);
      return setError(authError.code === "INVALID_PASSWORD" ? "Senha incorreta." : translateAuthError(authError));
    }
    router.replace("/login");
    router.refresh();
  };

  return (
    <Modal title="Excluir conta" role="alertdialog" onClose={onClose} busy={pending}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <p className="text-sm leading-relaxed text-muted">
          Isso apaga <strong className="text-text">para sempre</strong> sua conta e todos os seus dados: contas,
          lançamentos, cartões, investimentos, metas, cofrinhos e assinaturas. Não dá para desfazer.
        </p>
        <div className={field}>
          <label className={fieldLabel} htmlFor="delete-password">
            Sua senha
          </label>
          <div className={inputWrap}>
            <input
              id="delete-password"
              type="password"
              className={input}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              data-autofocus
            />
          </div>
        </div>
        <div className={field}>
          <label className={fieldLabel} htmlFor="delete-confirm">
            Digite EXCLUIR para confirmar
          </label>
          <div className={inputWrap}>
            <input
              id="delete-confirm"
              className={input}
              autoComplete="off"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
            />
          </div>
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="mt-1 flex justify-end gap-2.25">
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!ready || pending}
            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[22px] bg-neg px-4.5 text-[13.5px] font-semibold text-white transition hover:brightness-[1.07] active:scale-[0.97] disabled:cursor-default disabled:opacity-50"
          >
            {pending && <Spinner />}
            Excluir minha conta
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ContaView({
  name,
  email,
  createdAt,
  ai,
  pluggy,
  merchants,
  demo = false,
}: {
  name: string;
  email: string;
  createdAt: string;
  ai: AiStatus;
  pluggy: PluggyStatus;
  merchants: MerchantDTO[];
  demo?: boolean;
}) {
  const [deleting, setDeleting] = useState(false);
  const since = new Date(createdAt).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

  return (
    <div className={page}>
      <PageHeader title="Minha conta" sub={`Membro desde ${since}`} />

      {demo ? (
        <Section title="Conta de demonstração" description="Perfil, senha e exclusão ficam travados aqui.">
          <p className="text-sm leading-relaxed text-muted">
            Esta conta é compartilhada e usa dados fictícios. Para guardar suas próprias finanças, crie uma conta
            gratuita.
          </p>
        </Section>
      ) : (
        <>
          <Section title="Perfil" description="Como você aparece no app.">
            <ProfileForm name={name} email={email} />
          </Section>

          <Section
            title="Segurança"
            description="Troque sua senha. As sessões abertas em outros aparelhos serão encerradas."
          >
            <PasswordForm />
          </Section>

          <Section
            title="Inteligência artificial"
            description="Lance gastos escrevendo uma frase, categorize extratos e converse sobre suas finanças."
          >
            <AiSettingsForm status={ai} />
          </Section>

          {pluggy.enabled && (
            <Section
              title="Meu Pluggy"
              description="Puxe os lançamentos dos seus bancos pelo Open Finance, sem baixar CSV. Só para uso pessoal."
            >
              <PluggySettingsForm status={pluggy} />
            </Section>
          )}
        </>
      )}

      <Section
        title="Empresas"
        description="As empresas que você cadastrou, com nome e logo. Elas aparecem no select de empresa."
      >
        <MerchantManager merchants={merchants} />
      </Section>

      <Section
        title="Seus dados"
        description="Baixe uma cópia completa de tudo que você cadastrou, em JSON. É seu direito pela LGPD."
      >
        <a href="/api/conta/exportar" download className={`${btn} w-fit`}>
          <Icon name="arrow-down" size={15} sw={1.9} />
          Baixar meus dados
        </a>
      </Section>

      {!demo && (
        <Section danger title="Excluir conta" description="Remove sua conta e todos os dados de forma permanente.">
          <button
            type="button"
            className="inline-flex h-10 w-fit cursor-pointer items-center gap-1.75 rounded-[22px] border border-neg/30 bg-surface px-4 text-[13.5px] font-semibold text-neg transition hover:bg-neg-soft active:scale-[0.97]"
            onClick={() => setDeleting(true)}
          >
            <Icon name="trash" size={15} sw={1.9} />
            Excluir minha conta
          </button>
        </Section>
      )}

      {deleting && <DeleteAccountModal onClose={() => setDeleting(false)} />}
    </div>
  );
}
