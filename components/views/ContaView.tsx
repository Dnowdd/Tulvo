"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { AiSettingsForm } from "@/components/ai/AiSettingsForm";
import { MerchantManager } from "@/components/merchants/MerchantManager";
import { PluggyConnectionsLink } from "@/components/pluggy/PluggyConnectionLinks";
import { PluggySettingsForm } from "@/components/pluggy/PluggySettingsForm";
import { useTranslateAuthError } from "@/components/auth/AuthView";
import { ErrorBox, Spinner, accountInput, dangerBtn, dangerSolidBtn } from "@/components/account/AccountParts";
import { GoogleSection } from "@/components/account/GoogleSection";
import { NotificationsSection, type NotificationPrefsDTO } from "@/components/account/NotificationsSection";
import { PasskeysSection, type PasskeyDTO } from "@/components/account/PasskeysSection";
import { SessionsSection } from "@/components/account/SessionsSection";
import { TwoFactorSection } from "@/components/account/TwoFactorSection";
import { Icon } from "@/components/ui/Icon";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/ToastProvider";
import type { AiStatus } from "@/lib/ai/models";
import type { MerchantDTO } from "@/lib/merchants/types";
import type { PluggyStatus } from "@/lib/pluggy/config";
import type { ActiveSessionDTO } from "@/lib/sessions";
import { authClient } from "@/lib/auth-client";
import { btn, btnAccent, card, field, fieldLabel, inputWrap, page } from "@/lib/ui";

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

function ProfileForm({ name: initialName, email }: { name: string; email: string }) {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations("account");
  const tCommon = useTranslations("common");
  const translateAuthError = useTranslateAuthError();
  const [name, setName] = useState(initialName);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = name.trim();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    if (trimmed.length < 2) return setError(t("profile.nameTooShort"));
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.updateUser({ name: trimmed });
    setPending(false);
    if (authError) return setError(translateAuthError(authError));
    toast(t("profile.updated"));
    router.refresh();
  };

  return (
    <form className="flex max-w-md flex-col gap-4" onSubmit={submit}>
      <div className={field}>
        <label className={fieldLabel} htmlFor="profile-name">
          {t("profile.name")}
        </label>
        <div className={inputWrap}>
          <input
            id="profile-name"
            className={accountInput}
            value={name}
            maxLength={80}
            autoComplete="name"
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </div>
      <div className={field}>
        <span className={fieldLabel}>{t("profile.email")}</span>
        <div className={`${inputWrap} text-[14.5px] font-medium text-muted`}>{email}</div>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div>
        <button className={btnAccent} type="submit" disabled={pending || trimmed === initialName}>
          {pending && <Spinner />}
          {tCommon("actions.save")}
        </button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const toast = useToast();
  const t = useTranslations("account.security");
  const translateAuthError = useTranslateAuthError();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setError(null);
    if (next.length < 8) return setError(t("newTooShort"));
    if (next !== confirm) return setError(t("mismatch"));
    setPending(true);
    const { error: authError } = await authClient.changePassword({
      currentPassword: current,
      newPassword: next,
      revokeOtherSessions: true,
    });
    setPending(false);
    if (authError) {
      return setError(authError.code === "INVALID_PASSWORD" ? t("wrongCurrent") : translateAuthError(authError));
    }
    setCurrent("");
    setNext("");
    setConfirm("");
    toast(t("changed"));
  };

  const fields = [
    { id: "current-password", label: t("current"), value: current, set: setCurrent, auto: "current-password" },
    { id: "new-password", label: t("new"), value: next, set: setNext, auto: "new-password" },
    { id: "confirm-password", label: t("confirm"), value: confirm, set: setConfirm, auto: "new-password" },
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
              className={accountInput}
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
          {t("submit")}
        </button>
      </div>
    </form>
  );
}

function SetPasswordNotice({ email }: { email: string }) {
  const t = useTranslations("account.security.noPassword");
  const translateAuthError = useTranslateAuthError();
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.requestPasswordReset({ email, redirectTo: "/redefinir-senha" });
    setPending(false);
    if (authError) return setError(translateAuthError(authError));
    setSent(true);
  };

  return (
    <div className="flex max-w-md flex-col gap-3.5">
      <p className="text-sm leading-relaxed text-muted">{sent ? t("sent", { email }) : t("body")}</p>
      {error && <ErrorBox>{error}</ErrorBox>}
      {!sent && (
        <button type="button" className={`${btn} w-fit`} onClick={send} disabled={pending}>
          {pending && <Spinner />}
          {t("submit")}
        </button>
      )}
    </div>
  );
}

function DeleteAccountModal({ hasPassword, onClose }: { hasPassword: boolean; onClose: () => void }) {
  const router = useRouter();
  const t = useTranslations("account.delete");
  const tCommon = useTranslations("common");
  const translateAuthError = useTranslateAuthError();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = confirmation.trim().toUpperCase() === t("confirmWord") && (!hasPassword || password.length > 0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending || !ready) return;
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.deleteUser(hasPassword ? { password } : {});
    if (authError) {
      setPending(false);
      if (authError.code === "INVALID_PASSWORD") return setError(t("wrongPassword"));
      if (authError.code === "SESSION_EXPIRED") return setError(t("signInAgain"));
      return setError(translateAuthError(authError));
    }
    router.replace("/login");
    router.refresh();
  };

  return (
    <Modal title={t("title")} role="alertdialog" onClose={onClose} busy={pending}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <p className="text-sm leading-relaxed text-muted">
          {t.rich("body", { b: (chunks) => <strong className="text-text">{chunks}</strong> })}
        </p>
        {hasPassword && (
          <div className={field}>
            <label className={fieldLabel} htmlFor="delete-password">
              {t("password")}
            </label>
            <div className={inputWrap}>
              <input
                id="delete-password"
                type="password"
                className={accountInput}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                data-autofocus
              />
            </div>
          </div>
        )}
        <div className={field}>
          <label className={fieldLabel} htmlFor="delete-confirm">
            {t("confirmLabel", { word: t("confirmWord") })}
          </label>
          <div className={inputWrap}>
            <input
              id="delete-confirm"
              className={accountInput}
              autoComplete="off"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
            />
          </div>
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="mt-1 flex justify-end gap-2.25">
          <button type="button" className={btn} onClick={onClose} disabled={pending}>
            {tCommon("actions.cancel")}
          </button>
          <button type="submit" disabled={!ready || pending} className={dangerSolidBtn}>
            {pending && <Spinner />}
            {t("trigger")}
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
  security,
  notifications,
  demo = false,
}: {
  name: string;
  email: string;
  createdAt: string;
  ai: AiStatus;
  pluggy: PluggyStatus;
  merchants: MerchantDTO[];
  security: {
    hasPassword: boolean;
    twoFactorEnabled: boolean;
    passkeys: PasskeyDTO[];
    sessions: ActiveSessionDTO[];
    now: string;
    google: { enabled: boolean; linked: boolean; error: string | null };
  };
  notifications: { prefs: NotificationPrefsDTO; vapidPublicKey: string | null; pushEndpoints: string[] };
  demo?: boolean;
}) {
  const t = useTranslations("account");
  const tCommon = useTranslations("common");
  const importRules = useTranslations("importRules");
  const locale = useLocale();
  const [deleting, setDeleting] = useState(false);
  const since = new Date(createdAt).toLocaleDateString(locale, { month: "long", year: "numeric" });

  return (
    <div className={page}>
      <PageHeader title={t("header.title")} sub={t("header.memberSince", { since })} />

      {demo ? (
        <Section title={t("demo.title")} description={t("demo.description")}>
          <p className="text-sm leading-relaxed text-muted">{t("demo.body")}</p>
        </Section>
      ) : (
        <>
          <Section title={t("profile.title")} description={t("profile.description")}>
            <ProfileForm name={name} email={email} />
          </Section>

          <Section title={t("security.title")} description={t("security.description")}>
            {security.hasPassword ? <PasswordForm /> : <SetPasswordNotice email={email} />}
          </Section>

          <Section title={t("twoFactor.title")} description={t("twoFactor.description")}>
            <TwoFactorSection enabled={security.twoFactorEnabled} hasPassword={security.hasPassword} email={email} />
          </Section>

          <Section title={t("passkeys.title")} description={t("passkeys.description")}>
            <PasskeysSection passkeys={security.passkeys} />
          </Section>

          <Section title={t("sessions.title")} description={t("sessions.description")}>
            <SessionsSection sessions={security.sessions} now={security.now} />
          </Section>

          {security.google.enabled && (
            <Section title={t("google.title")} description={t("google.description")}>
              <GoogleSection
                linked={security.google.linked}
                canUnlink={security.hasPassword}
                linkError={security.google.error}
              />
            </Section>
          )}

          <Section title={t("notifications.title")} description={t("notifications.description")}>
            <NotificationsSection
              prefs={notifications.prefs}
              vapidPublicKey={notifications.vapidPublicKey}
              pushEndpoints={notifications.pushEndpoints}
            />
          </Section>

          <Section title={t("ai.title")} description={t("ai.description")}>
            <AiSettingsForm status={ai} />
          </Section>

          {pluggy.enabled && (
            <Section title={t("pluggy.title")} description={t("pluggy.description")}>
              <div className="grid gap-3">
                <PluggyConnectionsLink from="settings" />
                <PluggySettingsForm status={pluggy} />
              </div>
            </Section>
          )}
        </>
      )}

      <Section title={tCommon("language.label")} description={tCommon("language.description")}>
        <div className="w-fit">
          <LanguageSwitcher size="md" />
        </div>
      </Section>

      <Section title={t("merchants.title")} description={t("merchants.description")}>
        <MerchantManager merchants={merchants} />
      </Section>

      <Section title={importRules("title")} description={importRules("accountDescription")}>
        <Link id="import-rules" href="/import-rules" className={btn}>
          <Icon name="filter" size={15} />
          {importRules("manage")}
        </Link>
      </Section>

      <Section title={t("data.title")} description={t("data.description")}>
        <a href="/api/conta/exportar" download className={`${btn} w-fit`}>
          <Icon name="arrow-down" size={15} sw={1.9} />
          {t("data.download")}
        </a>
      </Section>

      {!demo && (
        <Section danger title={t("delete.title")} description={t("delete.description")}>
          <button type="button" className={dangerBtn} onClick={() => setDeleting(true)}>
            <Icon name="trash" size={15} sw={1.9} />
            {t("delete.trigger")}
          </button>
        </Section>
      )}

      {deleting && <DeleteAccountModal hasPassword={security.hasPassword} onClose={() => setDeleting(false)} />}
    </div>
  );
}
