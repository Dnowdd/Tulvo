"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { TagChip } from "@/components/tags/TagChip";
import { createTag } from "@/lib/actions/tags";
import { hueColor } from "@/lib/colors";
import {
  findTagByName,
  isValidTagName,
  normalizeTagName,
  pickTagHue,
  TAGS_PER_ENTRY_MAX,
  type TagRef,
} from "@/lib/tag-math";
import { field, fieldLabel } from "@/lib/ui";

interface TagInputProps {
  id?: string;
  tags: TagRef[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}

type Option = { type: "tag"; tag: TagRef } | { type: "create"; name: string };

const fold = (value: string, locale: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase(locale);

export function TagInput({ id, tags, value, onChange, disabled }: TagInputProps) {
  const t = useTranslations("tags");
  const locale = useLocale();
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const listId = `${inputId}-list`;
  const wrapper = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [created, setCreated] = useState<TagRef[]>([]);
  const [creating, setCreating] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [position, setPosition] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  }>({ top: 0, left: 0, width: 0, maxHeight: 260 });

  const all = [...tags, ...created.filter((tag) => !tags.some((item) => item.id === tag.id))];
  const selected = value.flatMap((tagId) => all.filter((tag) => tag.id === tagId));
  const full = value.length >= TAGS_PER_ENTRY_MAX;
  const trimmed = normalizeTagName(query);
  const needle = fold(trimmed, locale);
  const suggestions = all
    .filter((tag) => !value.includes(tag.id) && fold(tag.name, locale).includes(needle))
    .sort((a, b) => {
      const aStarts = fold(a.name, locale).startsWith(needle) ? 0 : 1;
      const bStarts = fold(b.name, locale).startsWith(needle) ? 0 : 1;
      return aStarts - bStarts || a.name.localeCompare(b.name, locale);
    })
    .slice(0, 8);
  const exact = findTagByName(all, trimmed);
  const options: Option[] = suggestions.map((tag) => ({ type: "tag", tag }));
  if (trimmed && !exact && isValidTagName(trimmed)) options.push({ type: "create", name: trimmed });
  const active = Math.min(activeIndex, options.length - 1);

  const measure = () => {
    const rect = wrapper.current?.getBoundingClientRect();
    if (!rect) return;
    const viewport = window.visualViewport;
    const height = viewport?.height ?? window.innerHeight;
    const offset = viewport?.offsetTop ?? 0;
    const below = height + offset - rect.bottom - 12;
    const above = rect.top - offset - 12;
    const atBottom = below >= 180 || below >= above;
    const width = Math.min(Math.max(rect.width, 220), window.innerWidth - 24);
    setPosition({
      ...(atBottom ? { top: rect.bottom + 5 } : { bottom: window.innerHeight - rect.top + 5 }),
      left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
      width,
      maxHeight: Math.max(100, Math.min(260, atBottom ? below : above)),
    });
  };

  const show = () => {
    if (disabled || full) return;
    measure();
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const reposition = () => measure();
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) measure();
  }, [open, value.length]);

  const add = (tagId: string) => {
    if (value.includes(tagId) || full) return;
    onChange([...value, tagId]);
    setQuery("");
    setActiveIndex(0);
    setError(null);
    setOpen(false);
  };

  const remove = (tagId: string) => {
    onChange(value.filter((item) => item !== tagId));
    inputRef.current?.focus();
  };

  const create = async (name: string) => {
    if (creating) return;
    setCreating(name);
    setError(null);
    try {
      const tag = await createTag({ name, hue: pickTagHue(name) });
      setCreated((list) => [...list, tag]);
      add(tag.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("errors.saveFailed"));
    } finally {
      setCreating(null);
      inputRef.current?.focus();
    }
  };

  const choose = (option: Option | undefined) => {
    if (!option) return;
    if (option.type === "tag") add(option.tag.id);
    else void create(option.name);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return show();
      setActiveIndex(Math.max(0, Math.min(options.length - 1, active + (event.key === "ArrowDown" ? 1 : -1))));
    } else if (event.key === "Enter" || (event.key === "," && trimmed)) {
      if (!open && event.key === "Enter" && !trimmed) return;
      event.preventDefault();
      if (exact && !value.includes(exact.id) && (event.key === "," || options[active]?.type !== "tag"))
        return add(exact.id);
      choose(options[active]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Backspace" && !query && value.length) {
      onChange(value.slice(0, -1));
    }
  };

  return (
    <div className={field}>
      <label className={fieldLabel} htmlFor={inputId}>
        {t("input.label")}
        {full && (
          <span className="text-[11.5px] font-medium text-faint">{t("input.limit", { max: TAGS_PER_ENTRY_MAX })}</span>
        )}
      </label>
      <div
        ref={wrapper}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            event.preventDefault();
            inputRef.current?.focus();
          }
        }}
        className={`flex min-h-11 w-full cursor-text flex-wrap items-center gap-1.5 rounded-field bg-surface-2 px-2.5 py-2 ring-1 ring-transparent transition focus-within:bg-surface focus-within:shadow-[0_0_0_4px_var(--accent-soft)] focus-within:ring-accent ${disabled ? "opacity-60" : ""}`}
      >
        {selected.map((tag) => (
          <TagChip key={tag.id} name={tag.name} hue={tag.hue}>
            <button
              type="button"
              disabled={disabled}
              className="-mr-1 flex size-4 cursor-pointer items-center justify-center rounded-full text-muted transition hover:bg-surface hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              aria-label={t("input.remove", { name: tag.name })}
              onClick={() => remove(tag.id)}
            >
              <Icon name="close" size={10} sw={2.2} />
            </button>
          </TagChip>
        ))}
        {!full && (
          <input
            ref={inputRef}
            id={inputId}
            role="combobox"
            disabled={disabled}
            autoComplete="off"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
            aria-label={t("input.searchLabel")}
            value={query}
            maxLength={40}
            placeholder={selected.length ? "" : t("input.placeholder")}
            onFocus={show}
            onClick={() => !open && show()}
            onBlur={() => setOpen(false)}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
              setError(null);
              if (!open) show();
            }}
            onKeyDown={onKeyDown}
            className="h-6 min-w-24 flex-1 bg-transparent px-1 text-[13px] text-text outline-none placeholder:text-faint"
          />
        )}
      </div>
      {error && (
        <p role="alert" className="text-[12.5px] font-semibold text-neg">
          {error}
        </p>
      )}
      {open &&
        (options.length > 0 || trimmed || !all.length) &&
        createPortal(
          <div
            id={listId}
            role="listbox"
            aria-label={t("input.optionsLabel")}
            style={position}
            onMouseDown={(event) => event.preventDefault()}
            className="fixed z-[350] overflow-y-auto rounded-[16px] bg-surface p-1 font-ui text-text shadow-popover ring-1 ring-border/70 motion-safe:animate-pop"
          >
            {options.map((option, index) => (
              <div
                key={option.type === "tag" ? option.tag.id : "create"}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                onMouseMove={() => setActiveIndex(index)}
                onClick={() => choose(option)}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm ${index === active ? "bg-surface-hover" : ""}`}
              >
                {option.type === "tag" ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: hueColor(option.tag.hue) }}
                    />
                    <span className="min-w-0 flex-1 truncate">{option.tag.name}</span>
                  </>
                ) : (
                  <>
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
                      {creating ? (
                        <span className="size-2.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                      ) : (
                        <Icon name="plus" size={12} sw={2.2} />
                      )}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {creating ? t("input.creating", { name: option.name }) : t("input.create", { name: option.name })}
                    </span>
                  </>
                )}
              </div>
            ))}
            {!options.length && (
              <p role="status" className="px-3 py-4 text-center text-xs text-muted">
                {all.length ? t("input.noMatches") : t("input.empty")}
              </p>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
