"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { ErrorBox, Spinner, dangerBtn, dangerSolidBtn } from "@/components/account/AccountParts";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { revokeOtherSessions, revokeSessionById } from "@/lib/actions/sessions";
import type { ActiveSessionDTO } from "@/lib/sessions";
import { btn } from "@/lib/ui";

function SessionRow({
  item,
  now,
  busy,
  onRevoke,
}: {
  item: ActiveSessionDTO;
  now: Date;
  busy: boolean;
  onRevoke: (item: ActiveSessionDTO) => void;
}) {
  const t = useTranslations("account.sessions");
  const format = useFormatter();
  const title =
    item.browser && item.os
      ? t("browserOn", { browser: item.browser, os: item.os })
      : (item.browser ?? item.os ?? t("unknownDevice"));
  const lastActive = new Date(item.lastActive);
  const details = [
    item.current ? t("activeNow") : t("lastActive", { when: format.relativeTime(lastActive, now) }),
    item.ip ? t("ip", { ip: item.ip }) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className="flex items-center gap-3 rounded-field bg-surface-2 py-2.5 pr-2.5 pl-3.5">
      <span className="flex size-9 flex-none items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
        <Icon name={item.device === "desktop" ? "device" : "phone"} size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-[14px] font-semibold text-text">{title}</span>
          {item.current && (
            <span className="rounded-full bg-pos-soft px-2 py-0.5 text-[11.5px] font-semibold text-pos">
              {t("thisDevice")}
            </span>
          )}
        </div>
        <div className="text-[12.5px] text-muted">{details}</div>
      </div>
      {!item.current && (
        <button
          type="button"
          className={`${btn} h-9 px-3.5 text-[13px]`}
          onClick={() => onRevoke(item)}
          disabled={busy}
          aria-label={t("revokeLabel", { device: title })}
        >
          {t("revoke")}
        </button>
      )}
    </li>
  );
}

export function SessionsSection({ sessions, now }: { sessions: ActiveSessionDTO[]; now: string }) {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations("account.sessions");
  const tCommon = useTranslations("common");
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const others = sessions.filter((item) => !item.current).length;
  const renderedAt = new Date(now);

  const revoke = (item: ActiveSessionDTO) => {
    setBusyId(item.id);
    setError(null);
    startTransition(async () => {
      const result = await revokeSessionById(item.id);
      setBusyId(null);
      if (!result.ok) return setError(t(`errors.${result.error}`));
      toast(t("revoked"));
      router.refresh();
    });
  };

  const revokeAll = () => {
    setError(null);
    startTransition(async () => {
      const result = await revokeOtherSessions();
      if (!result.ok) return setError(t(`errors.${result.error}`));
      setConfirmAll(false);
      toast(t("revokedAll"));
      router.refresh();
    });
  };

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <ul className="flex flex-col gap-2" aria-label={t("listLabel")}>
        {sessions.map((item) => (
          <SessionRow
            key={item.id}
            item={item}
            now={renderedAt}
            busy={pending && busyId === item.id}
            onRevoke={revoke}
          />
        ))}
      </ul>
      {error && !confirmAll && <ErrorBox>{error}</ErrorBox>}
      {others > 0 ? (
        <button type="button" className={dangerBtn} onClick={() => setConfirmAll(true)} disabled={pending}>
          {t("revokeAll.trigger")}
        </button>
      ) : (
        <p className="text-[13px] text-muted">{t("onlyThis")}</p>
      )}
      {confirmAll && (
        <Modal
          title={t("revokeAll.title")}
          description={t("revokeAll.description", { count: others })}
          role="alertdialog"
          onClose={() => setConfirmAll(false)}
          busy={pending}
        >
          <div className="flex flex-col gap-4">
            {error && <ErrorBox>{error}</ErrorBox>}
            <div className="flex justify-end gap-2.25">
              <button type="button" className={btn} onClick={() => setConfirmAll(false)} disabled={pending}>
                {tCommon("actions.cancel")}
              </button>
              <button type="button" className={dangerSolidBtn} onClick={revokeAll} disabled={pending}>
                {pending && <Spinner />}
                {t("revokeAll.submit")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
