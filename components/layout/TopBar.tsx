"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AnimatePresence, motion } from "motion/react";
import { Icon } from "@/components/ui/Icon";
import { Logo } from "@/components/brand/Logo";
import { useShell } from "@/components/layout/ShellProvider";
import { useTheme } from "@/components/theme/ThemeProvider";
import { authClient } from "@/lib/auth-client";
import type { SessionUser } from "@/components/layout/AppShell";
import { searchEntities } from "@/lib/actions/search";
import type { SearchResult } from "@/lib/search-types";
import { avatar, iconBtn, menuItem, popover } from "@/lib/ui";

const noopSubscribe = () => () => {};

const pop = {
  initial: { opacity: 0, y: -6, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.12 } },
  transition: { type: "spring" as const, stiffness: 500, damping: 34 },
};

const floating = "bg-surface shadow-card ring-1 ring-border/60 hover:bg-surface";

export function TopBar({ user }: { user: SessionUser }) {
  const t = useTranslations("shell");
  const { mode, toggleMode } = useTheme();
  const { openAdd, openAssistant, data } = useShell();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [mobileSearch, setMobileSearch] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const shortcut = useSyncExternalStore(
    noopSubscribe,
    () => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K"),
    () => "Ctrl K",
  );

  const menuRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLDivElement>(null);
  const receiptInput = useRef<HTMLInputElement>(null);
  const reqId = useRef(0);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target)) setMenuOpen(false);
      if (!bellRef.current?.contains(target)) setBellOpen(false);
      if (!searchRef.current?.contains(target)) setSearchOpen(false);
      if (!addRef.current?.contains(target)) setAddOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMobileSearch(true);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const id = ++reqId.current;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const found = await searchEntities(q);
        if (active && reqId.current === id) {
          setResults(found);
          setHighlight(0);
        }
      } finally {
        if (active && reqId.current === id) setSearching(false);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const handleSignOut = async () => {
    setSigningOut(true);
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  };

  const goTo = (href: string) => {
    setSearchOpen(false);
    setMobileSearch(false);
    setQuery("");
    router.push(href);
  };

  const notifications = data.notifications;
  const showResults = searchOpen && query.trim().length >= 2;

  return (
    <header className="relative z-30 flex flex-none items-center gap-2 px-4 pt-3 pb-1 md:gap-2.5 md:px-6 lg:px-8">
      <Link href="/" className="md:hidden" aria-label={t("nav.items.overview")}>
        <Logo size={34} />
      </Link>

      <div
        ref={searchRef}
        className={`max-md:absolute max-md:inset-x-3 max-md:top-2.5 max-md:z-40 md:relative ${mobileSearch ? "block" : "max-md:hidden"}`}
      >
        <div className="flex h-12 items-center gap-1 rounded-full bg-surface p-1.5 shadow-card ring-1 ring-border/60 transition-shadow focus-within:shadow-[0_0_0_4px_var(--accent-soft)] focus-within:ring-accent md:w-[min(480px,46vw)]">
          <label className="flex min-w-0 flex-1 cursor-text items-center gap-2.5 pr-1 pl-3 text-faint">
            <Icon name="search" size={17} />
            <input
              ref={inputRef}
              className="w-full min-w-0 bg-transparent text-[14px] text-text outline-none placeholder:text-faint"
              placeholder={t("search.placeholder")}
              value={query}
              aria-label={t("search.aria")}
              onChange={(e) => {
                const value = e.target.value;
                setQuery(value);
                setSearchOpen(true);
                if (value.trim().length >= 2) setSearching(true);
              }}
              onFocus={() => setSearchOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setSearchOpen(false);
                  setMobileSearch(false);
                  inputRef.current?.blur();
                }
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHighlight((h) => Math.min(h + 1, results.length - 1));
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHighlight((h) => Math.max(h - 1, 0));
                }
                if (e.key === "Enter" && results[highlight]) goTo(results[highlight].href);
              }}
            />
            <kbd className="hidden flex-none rounded-lg bg-surface-2 px-2 py-0.75 font-ui text-[11px] font-semibold text-faint lg:block">
              {shortcut}
            </kbd>
          </label>
          <div ref={addRef} className="flex-none">
            <button
              type="button"
              onClick={() => (mobileSearch ? setMobileSearch(false) : setAddOpen((open) => !open))}
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-ink-text transition-[transform,filter] hover:brightness-110 active:scale-95 max-md:px-2.5"
              aria-label={mobileSearch ? t("search.close") : t("search.add")}
              aria-haspopup={mobileSearch ? undefined : "menu"}
              aria-expanded={mobileSearch ? undefined : addOpen}
            >
              <span className="md:hidden">
                <Icon name="close" size={16} sw={2.2} />
              </span>
              <span className="flex items-center gap-1.5 max-md:hidden">
                <Icon name="plus" size={16} sw={2.2} />
                {t("search.addShort")}
              </span>
            </button>
            <input
              ref={receiptInput}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) openAdd({ receipt: file });
              }}
            />
            <AnimatePresence>
              {addOpen && (
                <motion.div
                  {...pop}
                  role="menu"
                  className={`${popover} absolute top-[calc(100%+8px)] right-0 z-50 w-72 origin-top-right`}
                >
                  <button
                    role="menuitem"
                    className={menuItem}
                    onClick={() => {
                      setAddOpen(false);
                      openAdd();
                    }}
                  >
                    <span className="flex size-9 flex-none items-center justify-center rounded-full bg-surface-2 text-muted">
                      <Icon name="plus" size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-text">{t("add.entry")}</span>
                      <span className="block truncate text-[11.5px] font-medium text-faint">{t("add.entrySub")}</span>
                    </span>
                  </button>
                  <button
                    role="menuitem"
                    className={menuItem}
                    onClick={() => {
                      setAddOpen(false);
                      if (data.ai.available) receiptInput.current?.click();
                      else openAdd({ scan: true });
                    }}
                  >
                    <span className="flex size-9 flex-none items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
                      <Icon name="receipt" size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-text">{t("add.scan")}</span>
                      <span className="block truncate text-[11.5px] font-medium text-faint">{t("add.scanSub")}</span>
                    </span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
        <AnimatePresence>
          {showResults && (
            <motion.div
              {...pop}
              className={`${popover} absolute top-[calc(100%+8px)] left-0 max-h-[60vh] w-full origin-top overflow-y-auto`}
            >
              {searching && results.length === 0 ? (
                <div className="flex items-center justify-center gap-2 px-3 py-7 text-[13px] text-faint">
                  <span className="size-3.5 animate-spin rounded-full border-2 border-border border-t-accent" />
                  {t("search.searching")}
                </div>
              ) : results.length === 0 ? (
                <div className="px-3 py-7 text-center text-[13px] text-faint">
                  {t("search.none", { query: query.trim() })}
                </div>
              ) : (
                results.map((r, index) => (
                  <motion.button
                    key={r.id}
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0, transition: { delay: index * 0.025 } }}
                    className={`${menuItem} ${index === highlight ? "bg-surface-2" : ""}`}
                    onMouseEnter={() => setHighlight(index)}
                    onClick={() => goTo(r.href)}
                  >
                    <span className="flex size-9 flex-none items-center justify-center rounded-full bg-surface-2 text-muted">
                      <Icon name={r.icon} size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-text">{r.title}</span>
                      <span className="block truncate text-[11.5px] font-medium text-faint">{r.sub}</span>
                    </span>
                  </motion.button>
                ))
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="flex-1" />

      <button
        className={`${iconBtn} ${floating} md:hidden`}
        onClick={() => {
          setMobileSearch(true);
          requestAnimationFrame(() => inputRef.current?.focus());
        }}
        aria-label={t("search.aria")}
      >
        <Icon name="search" size={18} />
      </button>

      <motion.button
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.92 }}
        className="flex size-10 cursor-pointer items-center justify-center rounded-full bg-accent text-accent-text shadow-[0_8px_18px_-10px_var(--accent)] max-md:hidden"
        onClick={openAssistant}
        title={t("assistant.title")}
        aria-label={t("assistant.open")}
        aria-haspopup="dialog"
      >
        <Icon name="sparkle" size={18} />
      </motion.button>

      <div ref={bellRef} className="md:relative">
        <button
          className={`${iconBtn} ${floating}`}
          onClick={() => setBellOpen((v) => !v)}
          aria-label={t("notifications.title")}
          aria-expanded={bellOpen}
        >
          <motion.span
            className="flex"
            animate={notifications.length ? { rotate: [0, -14, 12, -8, 6, 0] } : undefined}
            transition={{ duration: 0.9, delay: 0.8 }}
          >
            <Icon name="bell" size={18} />
          </motion.span>
          {notifications.length > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex size-4.5 items-center justify-center rounded-full bg-neg text-[10px] font-bold text-white ring-2 ring-bg">
              {Math.min(notifications.length, 9)}
            </span>
          )}
        </button>
        <AnimatePresence>
          {bellOpen && (
            <motion.div
              {...pop}
              className={`${popover} absolute top-[calc(100%+8px)] right-3 w-84 max-w-[calc(100vw-1.5rem)] origin-top-right md:right-0`}
            >
              <div className="flex items-center justify-between px-2.5 py-2">
                <span className="text-[14px] font-semibold">{t("notifications.title")}</span>
                {notifications.length > 0 && (
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11.5px] font-semibold text-muted">
                    {notifications.length}
                  </span>
                )}
              </div>
              {notifications.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-3 py-7 text-center text-[13px] text-faint">
                  <span className="flex size-10 items-center justify-center rounded-full bg-pos-soft text-pos">
                    <Icon name="check" size={18} />
                  </span>
                  {t("notifications.empty")}
                </div>
              ) : (
                notifications.map((n, index) => (
                  <motion.button
                    key={n.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0, transition: { delay: index * 0.04 } }}
                    className={menuItem}
                    onClick={() => {
                      setBellOpen(false);
                      router.push(n.href);
                    }}
                  >
                    <span
                      className={`flex size-9 flex-none items-center justify-center rounded-full ${n.tone === "pos" ? "bg-pos-soft text-pos" : "bg-accent-soft text-accent-soft-text"}`}
                    >
                      <Icon name={n.icon} size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-text">{n.title}</span>
                      <span className="block truncate text-[11.5px] font-medium text-faint">{n.sub}</span>
                    </span>
                  </motion.button>
                ))
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div ref={menuRef} className="md:relative">
        <button
          aria-label={t("user.accountMenu")}
          aria-expanded={menuOpen}
          className="flex size-10 cursor-pointer items-center justify-center rounded-full bg-surface shadow-card ring-1 ring-border/60 transition-transform active:scale-95"
          onClick={() => setMenuOpen((v) => !v)}
        >
          <span className={`${avatar} size-8 text-xs`}>{user.initials}</span>
        </button>
        <AnimatePresence>
          {menuOpen && (
            <motion.div
              {...pop}
              className={`${popover} absolute top-[calc(100%+8px)] right-3 w-66 max-w-[calc(100vw-1.5rem)] origin-top-right md:right-0`}
            >
              <div className="mb-1 flex items-center gap-2.75 rounded-[14px] bg-surface-2 p-2.5">
                <span className={`${avatar} size-9 text-sm`}>{user.initials}</span>
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-[13.5px] font-semibold">{user.name}</span>
                  <span className="block truncate text-xs text-faint">{user.email}</span>
                </span>
              </div>
              <Link href="/conta" onClick={() => setMenuOpen(false)} className={menuItem}>
                <Icon name="gear" size={16} />
                {t("user.account")}
              </Link>
              <button className={menuItem} onClick={toggleMode}>
                <Icon name={mode === "dark" ? "sun" : "moon"} size={16} />
                {mode === "dark" ? t("theme.light") : t("theme.dark")}
              </button>
              <button
                className={`${menuItem} md:hidden`}
                onClick={() => {
                  setMenuOpen(false);
                  openAssistant();
                }}
              >
                <Icon name="sparkle" size={16} />
                {t("assistant.title")}
              </button>
              <button
                className={`${menuItem} text-neg hover:bg-neg-soft disabled:cursor-default disabled:opacity-60`}
                onClick={handleSignOut}
                disabled={signingOut}
              >
                <Icon name="arrow" size={16} />
                {signingOut ? t("user.signingOut") : t("user.signOut")}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
}
