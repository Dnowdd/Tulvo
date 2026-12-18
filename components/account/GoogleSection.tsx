"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorBox, Spinner, StatusPill, dangerBtn } from "@/components/account/AccountParts";
import { GoogleLogo } from "@/components/auth/AltSignIn";
import { useToast } from "@/components/ui/ToastProvider";
import { authClient } from "@/lib/auth-client";
import { btnAccent } from "@/lib/ui";

const LINK_ERRORS: Record<string, "emailMismatch" | "linkedElsewhere" | "notVerified"> = {
  "email_doesn't_match": "emailMismatch",
  account_already_linked_to_different_user: "linkedElsewhere",
  unable_to_link_account: "notVerified",
};

export function GoogleSection({
  linked,
  canUnlink,
  linkError,
}: {
  linked: boolean;
  canUnlink: boolean;
  linkError: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations("account.google");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    linkError ? t(`errors.${linkError in LINK_ERRORS ? LINK_ERRORS[linkError] : "generic"}`) : null,
  );

  const connect = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.linkSocial({
      provider: "google",
      callbackURL: "/conta",
      errorCallbackURL: "/conta",
    });
    if (authError) {
      setPending(false);
      setError(t("errors.generic"));
    }
  };

  const disconnect = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.unlinkAccount({ providerId: "google" });
    setPending(false);
    if (authError) return setError(t("errors.lastMethod"));
    toast(t("disconnected"));
    router.replace("/conta");
    router.refresh();
  };

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex items-center gap-3.5 rounded-field bg-surface-2 p-4">
        <span className="flex size-10 flex-none items-center justify-center rounded-full bg-surface ring-1 ring-border">
          <GoogleLogo />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14.5px] font-semibold text-text">Google</span>
            <StatusPill on={linked}>{linked ? t("connected") : t("notConnected")}</StatusPill>
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">
            {linked ? (canUnlink ? t("connectedBody") : t("onlyMethod")) : t("notConnectedBody")}
          </p>
        </div>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      {linked ? (
        canUnlink && (
          <button type="button" className={dangerBtn} onClick={disconnect} disabled={pending}>
            {pending && <Spinner />}
            {t("disconnect")}
          </button>
        )
      ) : (
        <button type="button" className={`${btnAccent} w-fit`} onClick={connect} disabled={pending}>
          {pending && <Spinner />}
          {t("connect")}
        </button>
      )}
    </div>
  );
}
