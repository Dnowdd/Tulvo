"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorBox, Spinner, StatusPill } from "@/components/account/AccountParts";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/ToastProvider";
import { saveReminderPreferences, sendTestPush, subscribePush, unsubscribePush } from "@/lib/actions/reminders";
import { REMINDER_KINDS, type ReminderKind } from "@/lib/reminders-core";
import { btn, btnAccent } from "@/lib/ui";

export interface NotificationPrefsDTO {
  emailEnabled: boolean;
  kindBills: boolean;
  kindBudgets: boolean;
  kindGoals: boolean;
  digestHour: number;
}

const KIND_FIELD = { bills: "kindBills", budgets: "kindBudgets", goals: "kindGoals" } as const;

const HOURS = Array.from({ length: 24 }, (_, hour) => ({
  value: String(hour),
  label: `${String(hour).padStart(2, "0")}:00`,
}));

const subscribeNever = () => () => {};
const detectSupport = (): "yes" | "no" =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window ? "yes" : "no";

function toKey(base64: string) {
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6.5 w-11 flex-none cursor-pointer rounded-full transition-colors disabled:cursor-default disabled:opacity-55 ${checked ? "bg-accent" : "bg-border-strong"}`}
    >
      <span
        aria-hidden="true"
        className={`absolute top-0.75 left-0.75 size-5 rounded-full bg-surface shadow-sm transition-transform ${checked ? "translate-x-4.5" : ""}`}
      />
    </button>
  );
}

function Row({
  title,
  help,
  control,
  children,
}: {
  title: string;
  help: string;
  control?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-field bg-surface-2 p-4">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <div className="text-[14.5px] font-semibold text-text">{title}</div>
          <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{help}</p>
        </div>
        {control}
      </div>
      {children}
    </div>
  );
}

export function NotificationsSection({
  prefs,
  vapidPublicKey,
  pushEndpoints,
}: {
  prefs: NotificationPrefsDTO;
  vapidPublicKey: string | null;
  pushEndpoints: string[];
}) {
  const t = useTranslations("account.notifications");
  const toast = useToast();
  const router = useRouter();
  const [values, setValues] = useState(prefs);
  const [saving, startSaving] = useTransition();
  const support = useSyncExternalStore<"unknown" | "yes" | "no">(subscribeNever, detectSupport, () => "unknown");
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(values);

  useEffect(() => {
    if (!vapidPublicKey || support !== "yes") return;
    navigator.serviceWorker
      .getRegistration("/")
      .then((registration) => registration?.pushManager.getSubscription())
      .then((subscription) => setEndpoint(subscription?.endpoint ?? null))
      .catch(() => {});
  }, [vapidPublicKey, support]);

  const enabledHere = endpoint !== null && pushEndpoints.includes(endpoint);

  const update = (patch: Partial<NotificationPrefsDTO>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setValues(next);
    setError(null);
    startSaving(async () => {
      const result = await saveReminderPreferences(next);
      if (!result.ok) {
        setError(t("failed"));
        return;
      }
      toast(t("saved"));
      router.refresh();
    });
  };

  const enablePush = async () => {
    if (!vapidPublicKey || pushBusy) return;
    setPushBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setError(t("pushDenied"));
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: toKey(vapidPublicKey),
        }));
      const json = subscription.toJSON();
      const result = await subscribePush({
        endpoint: subscription.endpoint,
        p256dh: json.keys?.p256dh ?? "",
        auth: json.keys?.auth ?? "",
      });
      if (!result.ok) {
        setError(t("pushFailed"));
        return;
      }
      setEndpoint(subscription.endpoint);
      toast(t("pushEnabled"));
      router.refresh();
    } catch {
      setError(t("pushFailed"));
    } finally {
      setPushBusy(false);
    }
  };

  const disablePush = async () => {
    if (!endpoint || pushBusy) return;
    setPushBusy(true);
    setError(null);
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      await subscription?.unsubscribe();
      await unsubscribePush(endpoint);
      setEndpoint(null);
      toast(t("pushDisabled"));
      router.refresh();
    } catch {
      setError(t("pushFailed"));
    } finally {
      setPushBusy(false);
    }
  };

  const test = async () => {
    if (testing) return;
    setTesting(true);
    setError(null);
    const result = await sendTestPush();
    setTesting(false);
    if (result.ok) toast(t("pushTestSent"));
    else setError(t("pushTestFailed"));
  };

  return (
    <div className="flex max-w-xl flex-col gap-3">
      <Row
        title={t("emailLabel")}
        help={t("emailHelp")}
        control={
          <Switch
            checked={values.emailEnabled}
            label={t("emailLabel")}
            onChange={(next) => update({ emailEnabled: next })}
          />
        }
      />

      {vapidPublicKey && (
        <Row title={t("pushLabel")} help={support === "no" ? t("pushUnsupported") : t("pushHelp")}>
          {support === "yes" && (
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusPill on={enabledHere}>{enabledHere ? t("pushOn") : t("pushOff")}</StatusPill>
              {enabledHere ? (
                <>
                  <button type="button" className={btn} onClick={disablePush} disabled={pushBusy}>
                    {pushBusy && <Spinner />}
                    {t("pushDisable")}
                  </button>
                  <button type="button" className={btn} onClick={test} disabled={testing}>
                    {testing && <Spinner />}
                    {t("pushTest")}
                  </button>
                </>
              ) : (
                <button type="button" className={btnAccent} onClick={enablePush} disabled={pushBusy}>
                  {pushBusy && <Spinner />}
                  {t("pushEnable")}
                </button>
              )}
              {pushEndpoints.length > 0 && (
                <span className="text-[12.5px] text-muted">{t("pushDevices", { count: pushEndpoints.length })}</span>
              )}
            </div>
          )}
        </Row>
      )}

      <Row title={t("kindsLabel")} help="">
        <div className="flex flex-col gap-2.5">
          {REMINDER_KINDS.map((kind: ReminderKind) => (
            <label key={kind} className="flex cursor-pointer items-center gap-2.5 text-[14px] font-medium text-text">
              <input
                type="checkbox"
                className="size-4 accent-(--accent)"
                checked={values[KIND_FIELD[kind]]}
                onChange={(event) => update({ [KIND_FIELD[kind]]: event.target.checked })}
              />
              {t(`kinds.${kind}`)}
            </label>
          ))}
        </div>
      </Row>

      <Row
        title={t("timeLabel")}
        help={t("timeHelp")}
        control={
          <Select
            label={t("timeLabel")}
            value={String(values.digestHour)}
            options={HOURS}
            onChange={(next) => update({ digestHour: Number(next) })}
          />
        }
      />

      {error && <ErrorBox>{error}</ErrorBox>}
      {saving && <span className="sr-only">…</span>}
    </div>
  );
}
