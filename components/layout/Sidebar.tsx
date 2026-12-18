"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { motion } from "motion/react";
import { Icon } from "@/components/ui/Icon";
import { Logo, LogoMark } from "@/components/brand/Logo";
import { NAV_GROUPS, isActive } from "@/components/layout/nav";
import { useShell } from "@/components/layout/ShellProvider";
import { useTheme } from "@/components/theme/ThemeProvider";
import type { SessionUser } from "@/components/layout/AppShell";
import { avatar } from "@/lib/ui";
import { InstallAppEntry } from "@/components/pwa/InstallAppEntry";

export function Sidebar({ user }: { user: SessionUser }) {
  const t = useTranslations("shell");
  const pathname = usePathname();
  const { openAssistant, data } = useShell();
  const { mode, toggleMode } = useTheme();

  return (
    <aside className="hidden h-full flex-none p-3 pr-0 md:block">
      <div className="scrollbar-none flex h-full w-[68px] flex-col overflow-y-auto rounded-[28px] bg-panel px-2.5 py-4 shadow-card ring-1 ring-border/60 transition-colors duration-400 lg:w-[248px] lg:px-3.5 lg:py-5">
        <Link
          href="/"
          className="mb-6 flex items-center justify-center lg:justify-start lg:px-2"
          aria-label={t("nav.items.overview")}
        >
          <span className="lg:hidden">
            <LogoMark size={38} />
          </span>
          <Logo size={36} className="hidden lg:flex" />
        </Link>

        <nav aria-label={t("nav.main")} className="flex flex-col gap-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.key} className="flex flex-col gap-0.5">
              <span className="mb-1 hidden px-3 text-[11.5px] font-semibold text-faint lg:block">
                {t(`nav.groups.${group.key}`)}
              </span>
              {group.items.map(({ href, icon, key }) => {
                const label = t(`nav.items.${key}`);
                const active = isActive(pathname, href);
                return (
                  <Link
                    key={href}
                    href={href}
                    title={label}
                    aria-current={pathname === href ? "page" : active ? "location" : undefined}
                    className={`group relative flex h-10.5 items-center justify-center gap-3 rounded-full px-3 text-[14px] transition-colors lg:justify-start ${
                      active
                        ? "font-semibold text-ink-text"
                        : "font-medium text-muted hover:bg-surface-2 hover:text-text"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-active"
                        className="absolute inset-0 rounded-full bg-ink shadow-[0_8px_18px_-10px_var(--accent)]"
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      />
                    )}
                    <span className="relative z-10 transition-transform duration-200 group-hover:scale-110 group-active:scale-95">
                      <Icon name={icon} size={18} sw={active ? 2 : 1.75} />
                    </span>
                    <span className="relative z-10 max-lg:sr-only">{label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="min-h-6 flex-1" />

        <InstallAppEntry variant="sidebar" />

        <button
          type="button"
          onClick={openAssistant}
          className="group relative mb-3 hidden flex-none cursor-pointer overflow-hidden rounded-[22px] bg-accent p-4 text-left text-accent-text transition-transform duration-300 hover:-translate-y-0.5 active:scale-[0.98] lg:block"
        >
          <span className="pointer-events-none absolute -top-10 -right-8 size-28 rounded-full border border-white/25" />
          <span className="pointer-events-none absolute -top-4 -right-14 size-28 rounded-full border border-white/15" />
          <span className="relative flex size-8 items-center justify-center rounded-full bg-white/18">
            <Icon name="sparkle" size={16} />
          </span>
          <span className="relative mt-3 block text-[14px] leading-snug font-semibold">
            {data.ai.available ? t("assistant.askTitle") : t("assistant.enableTitle")}
          </span>
          <span className="relative mt-1 block text-[12px] leading-snug opacity-80">
            {data.ai.available ? t("assistant.askSub") : t("assistant.enableSub")}
          </span>
        </button>
        <button
          type="button"
          onClick={openAssistant}
          title={t("assistant.title")}
          className="mx-auto mb-3 flex size-11 cursor-pointer items-center justify-center rounded-full bg-accent-soft text-accent-soft-text transition-transform hover:scale-105 lg:hidden"
        >
          <Icon name="sparkle" size={18} />
        </button>

        <div className="flex flex-none items-center gap-2 rounded-[20px] p-1 lg:bg-surface-2 lg:p-1.5">
          <Link
            href="/conta"
            title={t("user.account")}
            className="flex min-w-0 flex-1 items-center justify-center gap-2.5 rounded-[16px] p-1 transition-colors hover:bg-surface-hover lg:justify-start"
          >
            <span className={`${avatar} size-9 text-[13px]`}>{user.initials}</span>
            <span className="hidden min-w-0 flex-1 leading-[1.2] lg:block">
              <span className="block truncate text-[13.5px] font-semibold">{user.name}</span>
              <span className="block truncate text-[11.5px] text-faint">{user.email}</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={toggleMode}
            title={mode === "dark" ? t("theme.light") : t("theme.dark")}
            aria-label={mode === "dark" ? t("theme.light") : t("theme.dark")}
            className="hidden size-9 flex-none cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-hover hover:text-text lg:flex"
          >
            <motion.span key={mode} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }}>
              <Icon name={mode === "dark" ? "sun" : "moon"} size={17} />
            </motion.span>
          </button>
        </div>
      </div>
    </aside>
  );
}
