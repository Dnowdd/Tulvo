"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import * as Popover from "@radix-ui/react-popover";
import { useTranslations } from "next-intl";
import { AnimatePresence, motion } from "motion/react";
import { MerchantLogo } from "@/components/merchants/MerchantLogo";
import { Icon } from "@/components/ui/Icon";
import { dialogContainer } from "@/components/ui/portal-container";
import { createMerchant, searchMerchants, suggestMerchant } from "@/lib/actions/merchants";
import { LogoError, resizeLogo } from "@/lib/merchants/resize-image";
import type { MerchantDTO } from "@/lib/merchants/types";
import { btnAccent, field, fieldLabel, inputWrap } from "@/lib/ui";

interface MerchantSelectProps {
  value: MerchantDTO | null;
  onChange: (merchant: MerchantDTO | null) => void;
  description?: string;
  label?: string;
}

const triggerCls =
  "flex min-h-11.5 w-full cursor-pointer items-center gap-2.5 rounded-field bg-surface-2 px-3 py-2 text-left text-[14.5px] font-medium text-text outline-none ring-1 ring-transparent transition hover:ring-border focus-visible:bg-surface focus-visible:ring-accent focus-visible:shadow-[0_0_0_4px_var(--accent-soft)] data-[state=open]:bg-surface data-[state=open]:ring-accent";

export function MerchantSelect({ value, onChange, description, label }: MerchantSelectProps) {
  const t = useTranslations("merchants.select");
  const tCommon = useTranslations("common");
  const id = useId();
  const listId = `${id}-list`;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<MerchantDTO[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState(false);
  const [auto, setAuto] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const requestRef = useRef(0);
  const valueRef = useRef(value);
  const autoRef = useRef(auto);

  useEffect(() => {
    valueRef.current = value;
    autoRef.current = auto;
  });

  useEffect(() => {
    if (!open || creating) return;
    const req = ++requestRef.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const result = await searchMerchants(query, 0);
        if (req !== requestRef.current) return;
        setItems(result.items);
        setHasMore(result.hasMore);
        setPage(0);
        setActive(0);
      } finally {
        if (req === requestRef.current) setLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [open, query, creating]);

  useEffect(() => {
    const text = description?.trim() ?? "";
    if (dismissed || text.length < 3) return;
    if (valueRef.current && !autoRef.current) return;
    let alive = true;
    const timer = setTimeout(async () => {
      const found = await suggestMerchant(text).catch(() => null);
      if (!alive || (valueRef.current && !autoRef.current)) return;
      if (found && found.id !== valueRef.current?.id) {
        setAuto(true);
        onChange(found);
      } else if (!found && autoRef.current && valueRef.current) {
        setAuto(false);
        onChange(null);
      }
    }, 380);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [description, dismissed, onChange]);

  const loadMore = async () => {
    const req = ++requestRef.current;
    setLoading(true);
    try {
      const result = await searchMerchants(query, page + 1);
      if (req !== requestRef.current) return;
      setItems((prev) => [...prev, ...result.items.filter((m) => !prev.some((p) => p.id === m.id))]);
      setHasMore(result.hasMore);
      setPage(page + 1);
    } finally {
      if (req === requestRef.current) setLoading(false);
    }
  };

  const choose = (merchant: MerchantDTO | null) => {
    setAuto(false);
    if (!merchant) setDismissed(true);
    onChange(merchant);
    setOpen(false);
  };

  const openChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setQuery("");
      setCreating(false);
    }
  };

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setActive((i) => Math.max(0, Math.min(items.length - 1, i + delta)));
      requestAnimationFrame(() =>
        document
          .getElementById(`${listId}-${Math.max(0, Math.min(items.length - 1, active + delta))}`)
          ?.scrollIntoView({
            block: "nearest",
          }),
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (items[active]) choose(items[active]);
      else if (query.trim()) setCreating(true);
    }
  };

  return (
    <div className={field}>
      <span className={fieldLabel}>
        <label htmlFor={id}>{label ?? t("label")}</label>
        <AnimatePresence>
          {auto && value && (
            <motion.span
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-soft-text"
            >
              <Icon name="sparkle" size={11} />
              Detectada pelo nome
            </motion.span>
          )}
        </AnimatePresence>
      </span>
      <Popover.Root modal open={open} onOpenChange={openChange}>
        <span ref={setAnchor} className="flex min-w-0">
          <Popover.Trigger id={id} className={triggerCls}>
            <AnimatePresence mode="popLayout" initial={false}>
              {value ? (
                <motion.span
                  key={value.id}
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}
                  className="flex"
                >
                  <MerchantLogo merchant={value} size={28} />
                </motion.span>
              ) : (
                <motion.span
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex size-7 items-center justify-center rounded-full bg-surface text-faint ring-1 ring-border"
                >
                  <Icon name="tag" size={13} />
                </motion.span>
              )}
            </AnimatePresence>
            <span className={`min-w-0 flex-1 truncate ${value ? "" : "font-normal text-faint"}`}>
              {value?.name ?? t("placeholder")}
            </span>
            <span className="shrink-0 rotate-90 text-faint">
              <Icon name="chevron" size={13} sw={2} />
            </span>
          </Popover.Trigger>
        </span>
        <Popover.Portal container={dialogContainer(anchor)}>
          <Popover.Content
            align="start"
            sideOffset={6}
            collisionPadding={12}
            className="z-[300] w-[min(var(--radix-popover-trigger-width),calc(100vw-24px))] min-w-[280px] rounded-[22px] bg-surface p-2 font-ui shadow-popover ring-1 ring-border/70 outline-none motion-safe:animate-pop"
          >
            {creating ? (
              <CreateMerchantForm
                initialName={query}
                onCancel={() => setCreating(false)}
                onCreated={(merchant) => choose(merchant)}
              />
            ) : (
              <>
                <div className="flex h-10.5 items-center gap-2 rounded-[14px] bg-surface-2 px-3">
                  <Icon name="search" size={15} />
                  <input
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={onKey}
                    placeholder={t("search")}
                    aria-label={t("search")}
                    aria-controls={listId}
                    aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
                    className="w-full bg-transparent text-[14px] text-text outline-none placeholder:text-faint"
                  />
                  {loading && (
                    <span className="size-3.5 flex-none animate-spin rounded-full border-2 border-border border-t-accent" />
                  )}
                </div>
                <ul id={listId} role="listbox" aria-label={t("listLabel")} className="mt-1.5 max-h-64 overflow-y-auto">
                  {items.map((merchant, i) => {
                    const selected = merchant.id === value?.id;
                    return (
                      <li
                        key={merchant.id}
                        id={`${listId}-${i}`}
                        role="option"
                        aria-selected={selected}
                        onMouseEnter={() => setActive(i)}
                        onClick={() => choose(merchant)}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-[14px] px-2 py-1.75 text-[14px] font-medium text-text ${
                          i === active ? "bg-surface-2" : ""
                        }`}
                      >
                        <MerchantLogo merchant={merchant} size={30} />
                        <span className="min-w-0 flex-1 truncate">{merchant.name}</span>
                        {merchant.custom && (
                          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">
                            {t("mine")}
                          </span>
                        )}
                        {selected && <Icon name="check" size={15} sw={2.2} />}
                      </li>
                    );
                  })}
                  {!loading && items.length === 0 && (
                    <li className="px-3 py-4 text-center text-[13px] text-muted">{t("empty")}</li>
                  )}
                </ul>
                {hasMore && (
                  <button
                    type="button"
                    onClick={loadMore}
                    disabled={loading}
                    className="mt-1 h-9 w-full cursor-pointer rounded-[12px] text-[13px] font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-text"
                  >
                    {tCommon("actions.showMore")}
                  </button>
                )}
                <div className="mt-1.5 flex gap-1.5 border-t border-border pt-1.5">
                  <button
                    type="button"
                    onClick={() => setCreating(true)}
                    className="flex h-9.5 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[12px] px-2.5 text-[13px] font-semibold text-accent-soft-text transition-colors hover:bg-accent-soft"
                  >
                    <Icon name="plus" size={14} sw={2.2} />
                    <span className="truncate">{query.trim() ? t("register", { name: query.trim() }) : t("new")}</span>
                  </button>
                  {value && (
                    <button
                      type="button"
                      onClick={() => choose(null)}
                      className="h-9.5 cursor-pointer rounded-[12px] px-3 text-[13px] font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-text"
                    >
                      {tCommon("actions.remove")}
                    </button>
                  )}
                </div>
              </>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

function CreateMerchantForm({
  initialName,
  onCancel,
  onCreated,
}: {
  initialName: string;
  onCancel: () => void;
  onCreated: (merchant: MerchantDTO) => void;
}) {
  const t = useTranslations("merchants");
  const tCommon = useTranslations("common");
  const [name, setName] = useState(initialName.trim());
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      setImage(await resizeLogo(file));
    } catch (e) {
      setError(e instanceof LogoError ? t(`errors.${e.code}`) : t("errors.unreadable"));
    }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      onCreated(await createMerchant({ name, image }));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("errors.saveMerchant"));
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-1.5">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCancel}
          aria-label={t("select.backToList")}
          className="flex size-8 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-surface-2"
        >
          <span className="rotate-180">
            <Icon name="chevron" size={13} sw={2} />
          </span>
        </button>
        <span className="text-[14px] font-semibold text-text">{t("select.new")}</span>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="group relative flex size-16 flex-none cursor-pointer items-center justify-center overflow-hidden rounded-full bg-surface-2 text-faint ring-1 ring-border transition hover:ring-accent"
          aria-label={image ? t("select.changeImage") : t("select.chooseImage")}
        >
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="" className="size-full object-cover" />
          ) : name.trim() ? (
            <MerchantLogo merchant={{ name, color: null, iconPath: null, imageUrl: null }} size={64} />
          ) : (
            <Icon name="plus" size={18} />
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
            {t("select.image")}
          </span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => pickFile(e.target.files?.[0])}
        />
        <div className={`${inputWrap} min-w-0 flex-1`}>
          <input
            autoFocus
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (name.trim() && !saving) save();
              }
            }}
            placeholder={t("select.namePlaceholder")}
            aria-label={t("select.namePlaceholder")}
            className="w-full bg-transparent text-[14px] text-text outline-none placeholder:text-faint"
          />
        </div>
      </div>
      {image && (
        <button
          type="button"
          onClick={() => setImage(null)}
          className="-mt-1 self-start text-[12px] font-semibold text-muted hover:text-text"
        >
          {t("manager.removeImage")}
        </button>
      )}
      {error && <p className="text-[12.5px] text-neg">{error}</p>}
      <button type="button" className={`${btnAccent} w-full`} disabled={!name.trim() || saving} onClick={save}>
        {saving ? tCommon("actions.saving") : t("select.save")}
      </button>
    </div>
  );
}
