import "server-only";
import { createHash } from "node:crypto";
import type { ReactElement } from "react";
import { Resend } from "resend";
import PasswordChangedEmail from "@/emails/PasswordChangedEmail";
import ResetPasswordEmail from "@/emails/ResetPasswordEmail";
import VerifyEmail from "@/emails/VerifyEmail";

const apiKey = process.env.RESEND_API_KEY;
const from = process.env.EMAIL_FROM;
const resend = apiKey ? new Resend(apiKey) : null;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export const appUrl = () => (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");

async function send({
  to,
  subject,
  react,
  idempotencyKey,
  devLink,
}: {
  to: string;
  subject: string;
  react: ReactElement;
  idempotencyKey: string;
  devLink?: string;
}) {
  if (!resend) {
    if (process.env.NODE_ENV === "production") throw new Error("RESEND_API_KEY não configurada.");
    console.info(`[email] ${subject} → ${to}${devLink ? `\n${devLink}` : ""}`);
    return;
  }
  if (!from) throw new Error("EMAIL_FROM não configurado.");
  const { error } = await resend.emails.send({ from, to, subject, react }, { idempotencyKey });
  if (error) console.error(`[email] Falha ao enviar "${subject}": ${error.message}`);
}

export function sendVerificationEmail(user: { id: string; name: string; email: string }, url: string, token: string) {
  return send({
    to: user.email,
    subject: "Confirme seu e-mail no Minhas Finanças",
    react: VerifyEmail({ name: user.name, url, baseUrl: appUrl() }),
    idempotencyKey: `verify-email/${digest(token)}`,
    devLink: url,
  });
}

export function sendResetPasswordEmail(user: { id: string; name: string; email: string }, url: string, token: string) {
  return send({
    to: user.email,
    subject: "Redefina sua senha do Minhas Finanças",
    react: ResetPasswordEmail({ name: user.name, url, baseUrl: appUrl() }),
    idempotencyKey: `reset-password/${digest(token)}`,
    devLink: url,
  });
}

export function sendPasswordChangedEmail(user: { id: string; name: string; email: string }) {
  return send({
    to: user.email,
    subject: "Sua senha do Minhas Finanças foi alterada",
    react: PasswordChangedEmail({ name: user.name, baseUrl: appUrl() }),
    idempotencyKey: `password-changed/${user.id}/${Date.now()}`,
  });
}
