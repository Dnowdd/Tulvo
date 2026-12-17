"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { useShell } from "@/components/layout/ShellProvider";
import { scanReceipt, type ScannedReceipt } from "@/lib/actions/ai";
import { ReceiptFileError, prepareReceiptFile } from "@/lib/ai/receipt-file";
import { btn, iconBtn, link } from "@/lib/ui";

const ACCEPT = "image/*,application/pdf";

interface ReceiptScanProps {
  ai: boolean;
  initialFile?: File | null;
  requested?: boolean;
  onScanned: (receipt: ScannedReceipt) => void;
  onBusyChange?: (busy: boolean) => void;
}

export function ReceiptScan({ ai, initialFile, requested = false, onScanned, onBusyChange }: ReceiptScanProps) {
  const t = useTranslations("extrato.modal.scan");
  const { data } = useShell();
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const started = useRef(false);
  const [reading, setReading] = useState(Boolean(ai && initialFile));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState(!ai && requested);

  const read = async (file: File) => {
    setReading(true);
    onBusyChange?.(true);
    setError(null);
    try {
      const prepared = await prepareReceiptFile(file);
      const form = new FormData();
      form.append("file", prepared);
      const result = await scanReceipt(form);
      if (result.ok) onScanned(result.data);
      else setError(result.error);
    } catch (cause) {
      setError(cause instanceof ReceiptFileError ? t(`errors.${cause.code}`) : t("errors.failed"));
    } finally {
      setReading(false);
      onBusyChange?.(false);
    }
  };

  const readRef = useRef(read);
  useEffect(() => {
    readRef.current = read;
  });

  useEffect(() => {
    if (started.current || !ai || !initialFile) return;
    started.current = true;
    void readRef.current(initialFile);
  }, [ai, initialFile]);

  const pick = (input: HTMLInputElement | null) => {
    if (reading) return;
    if (!ai) return setNotice(true);
    input?.click();
  };

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void read(file);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3 rounded-[18px] bg-surface-2 p-2.5 pl-3" aria-busy={reading}>
        <span className="flex size-9 flex-none items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
          {reading ? (
            <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
          ) : (
            <Icon name="receipt" size={17} />
          )}
        </span>
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className="text-[13.5px] font-semibold text-text">{reading ? t("reading") : t("title")}</p>
          <p className="text-xs leading-snug text-muted">{reading ? t("readingHint") : t("hint")}</p>
        </div>
        {!reading && (
          <div className="flex flex-none items-center gap-1.5">
            <button
              type="button"
              className={`${iconBtn} hidden bg-surface! hover:bg-surface-hover! pointer-coarse:flex`}
              onClick={() => pick(cameraInput.current)}
              aria-label={t("camera")}
              title={t("camera")}
            >
              <Icon name="camera" size={17} />
            </button>
            <button
              type="button"
              className={`${btn} bg-surface! hover:bg-surface-hover!`}
              onClick={() => pick(fileInput.current)}
            >
              {t("choose")}
            </button>
          </div>
        )}
        <input ref={fileInput} type="file" accept={ACCEPT} className="hidden" tabIndex={-1} onChange={onFile} />
        <input
          ref={cameraInput}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          tabIndex={-1}
          onChange={onFile}
        />
      </div>
      {error && (
        <p role="alert" className="px-1 text-[12.5px] font-semibold text-neg">
          {error}
        </p>
      )}
      {notice && !ai && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-accent-soft px-3 py-2.5 text-xs leading-relaxed text-accent-soft-text">
          <span>{data.ai.canEdit ? t("off") : t("demo")}</span>
          {data.ai.canEdit && (
            <Link href="/conta" prefetch={false} className={`${link} bg-surface text-text`}>
              {t("configure")}
              <Icon name="external" size={13} />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
