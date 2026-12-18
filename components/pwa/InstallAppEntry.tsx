"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import {
  dismissInstall,
  getInstallMode,
  getServerInstallMode,
  promptInstall,
  subscribeInstall,
} from "@/components/pwa/install-store";

export function InstallAppEntry({ variant, onAction }: { variant: "sidebar" | "menu"; onAction?: () => void }) {
  const t = useTranslations("shell.install");
  const mode = useSyncExternalStore(subscribeInstall, getInstallMode, getServerInstallMode);
  const [iosHelp, setIosHelp] = useState(false);

  if (!mode && !iosHelp) return null;

  const install = () => {
    if (mode === "prompt") {
      onAction?.();
      void promptInstall();
    } else {
      setIosHelp(true);
    }
  };

  const steps = [
    { icon: "share" as const, text: t("iosStep1") },
    { icon: "plus" as const, text: t("iosStep2") },
    { icon: "check" as const, text: t("iosStep3") },
  ];

  return (
    <>
      {mode &&
        (variant === "sidebar" ? (
          <div className="relative mb-3 hidden flex-none items-center gap-3 rounded-[20px] bg-surface-2 p-3 pr-2 lg:flex">
            <span className="flex size-9 flex-none items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
              <Icon name="download" size={17} />
            </span>
            <button type="button" onClick={install} className="min-w-0 flex-1 cursor-pointer text-left">
              <span className="block truncate text-[13px] font-semibold">{t("title")}</span>
              <span className="block text-[11.5px] leading-snug text-faint">{t("sub")}</span>
            </button>
            <button
              type="button"
              onClick={dismissInstall}
              aria-label={t("dismiss")}
              title={t("dismiss")}
              className="flex size-7 flex-none cursor-pointer items-center justify-center self-start rounded-full text-faint transition-colors hover:bg-surface-hover hover:text-text"
            >
              <Icon name="close" size={13} />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-[18px] bg-surface-2 p-3">
            <span className="flex size-10 flex-none items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
              <Icon name="download" size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-semibold">{t("title")}</span>
              <span className="block text-[12px] leading-snug text-faint">{t("sub")}</span>
            </span>
            <button
              type="button"
              onClick={install}
              className="flex-none cursor-pointer rounded-full bg-accent px-3.5 py-2 text-[12.5px] font-semibold text-accent-text transition-transform active:scale-95"
            >
              {t("action")}
            </button>
            <button
              type="button"
              onClick={dismissInstall}
              aria-label={t("dismiss")}
              title={t("dismiss")}
              className="flex size-8 flex-none cursor-pointer items-center justify-center rounded-full text-faint transition-colors hover:bg-surface-hover hover:text-text"
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        ))}

      {iosHelp && (
        <Modal title={t("iosTitle")} onClose={() => setIosHelp(false)}>
          <ol className="flex flex-col gap-2.5">
            {steps.map((step, index) => (
              <li key={step.icon} className="flex items-center gap-3 rounded-[18px] bg-surface-2 p-3">
                <span className="flex size-9 flex-none items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
                  <Icon name={step.icon} size={17} />
                </span>
                <span className="text-[13.5px] leading-snug">
                  <span className="mr-1 font-semibold tabular-nums">{index + 1}.</span>
                  {step.text}
                </span>
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={() => setIosHelp(false)}
            className="mt-4 w-full cursor-pointer rounded-full bg-ink py-3 text-[14px] font-semibold text-ink-text"
          >
            {t("gotIt")}
          </button>
        </Modal>
      )}
    </>
  );
}
