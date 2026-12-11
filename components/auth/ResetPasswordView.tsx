"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AuthError, AuthHeading, AuthShell, PasswordField, Spinner, authSubmit } from "@/components/auth/AuthShell";
import { translateAuthError } from "@/components/auth/AuthView";
import { authClient } from "@/lib/auth-client";

export function ResetPasswordView({ token }: { token: string | null }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [invalid, setInvalid] = useState(!token);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending || !token) return;
    setError(null);
    if (password.length < 8) return setError("A senha precisa ter pelo menos 8 caracteres.");
    if (password !== confirm) return setError("As senhas não coincidem.");
    setPending(true);
    const { error: authError } = await authClient.resetPassword({ newPassword: password, token });
    setPending(false);
    if (authError) {
      if (authError.code === "INVALID_TOKEN") return setInvalid(true);
      return setError(translateAuthError(authError));
    }
    setDone(true);
  };

  if (invalid) {
    return (
      <AuthShell>
        <AuthHeading
          title="Link inválido ou expirado"
          subtitle="Por segurança, o link de redefinição vale por 1 hora e só pode ser usado uma vez. Peça um novo."
        />
        <Link href="/login?modo=recuperar" className={authSubmit}>
          Pedir novo link
        </Link>
      </AuthShell>
    );
  }

  if (done) {
    return (
      <AuthShell>
        <AuthHeading
          title="Senha redefinida"
          subtitle="Pronto! Use a nova senha para entrar. Por segurança, encerramos as sessões abertas em outros aparelhos."
        />
        <Link href="/login" className={authSubmit}>
          Ir para o login
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <AuthHeading title="Crie uma nova senha" subtitle="Escolha uma senha forte, com pelo menos 8 caracteres." />
      <form className="flex flex-col gap-3.75" onSubmit={handleSubmit}>
        <PasswordField
          id="new-password"
          label="Nova senha"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          placeholder="Mínimo de 8 caracteres"
        />
        <PasswordField
          id="confirm-password"
          label="Confirme a nova senha"
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
          placeholder="Digite de novo"
        />
        {error && <AuthError>{error}</AuthError>}
        <button className={authSubmit} type="submit" disabled={pending}>
          {pending && <Spinner />}
          {pending ? "Salvando…" : "Salvar nova senha"}
        </button>
      </form>
    </AuthShell>
  );
}
