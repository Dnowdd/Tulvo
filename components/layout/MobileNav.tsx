"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { motion } from "motion/react";
import { useShell } from "@/components/layout/ShellProvider";
import { NAV, NAV_GROUPS, isActive, type NavItem } from "@/components/layout/nav";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { InstallAppEntry } from "@/components/pwa/InstallAppEntry";

const PRIMARY = ["/", "/extrato", "/cartoes"];
const SHORT: Record<string, "home" | "statement" | "cards"> = {
  "/": "home",
  "/extrato": "statement",
  "/cartoes": "cards",
};
const spring = { type: "spring" as const, stiffness: 480, damping: 36 };

function TabLink({ item, active }: { item: NavItem; active: boolean }) {
  const t = useTranslations("shell.nav");
  const short = SHORT[item.href];
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10.5px] font-semibold transition-colors ${
        active ? "text-ink-text" : "text-muted"
      }`}
    >
      {active && (
        <motion.span layoutId="mobile-tab" className="absolute inset-0 rounded-full bg-ink" transition={spring} />
      )}
      <span className="relative">
        <Icon name={item.icon} size={19} sw={active ? 2.1 : 1.8} />
      </span>
      <span className="relative truncate">{short ? t(`short.${short}`) : t(`items.${item.key}`)}</span>
    </Link>
  );
}

export function MobileNav() {
  const t = useTranslations("shell");
  const pathname = usePathname();
  const { openAdd, openAssistant } = useShell();
  const [moreOpen, setMoreOpen] = useState(false);

  const primary = PRIMARY.map((href) => NAV.find((item) => item.href === href)!);
  const restActive = !PRIMARY.some((href) => isActive(pathname, href));

  return (
    <>
      <nav
        aria-label={t("nav.main")}
        className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 md:hidden"
      >
        <div className="flex h-16 items-stretch gap-1 rounded-full bg-surface/85 p-1.5 shadow-popover ring-1 ring-border/60 backdrop-blur-xl">
          <TabLink item={primary[0]} active={isActive(pathname, primary[0].href)} />
          <TabLink item={primary[1]} active={isActive(pathname, primary[1].href)} />
          <div className="flex flex-1 items-center justify-center">
            <motion.button
              whileTap={{ scale: 0.88, rotate: 90 }}
              aria-label={t("search.add")}
              onClick={() => openAdd()}
              className="flex size-12 cursor-pointer items-center justify-center rounded-full bg-accent text-accent-text shadow-[0_10px_24px_-8px_var(--accent)]"
            >
              <Icon name="plus" size={22} sw={2.3} />
            </motion.button>
          </div>
          <TabLink item={primary[2]} active={isActive(pathname, primary[2].href)} />
          <button
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            className={`relative flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10.5px] font-semibold transition-colors ${
              restActive ? "text-ink-text" : "text-muted"
            }`}
          >
            {restActive && (
              <motion.span layoutId="mobile-tab" className="absolute inset-0 rounded-full bg-ink" transition={spring} />
            )}
            <span className="relative">
              <Icon name="dots" size={19} />
            </span>
            <span className="relative">{t("nav.more")}</span>
          </button>
        </div>
      </nav>

      {moreOpen && (
        <Modal title={t("nav.menu")} onClose={() => setMoreOpen(false)}>
          <div className="flex flex-col gap-4">
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                openAssistant();
              }}
              className="flex cursor-pointer items-center gap-3 rounded-[20px] bg-accent p-3.5 text-left text-accent-text"
            >
              <span className="flex size-10 items-center justify-center rounded-full bg-white/20">
                <Icon name="sparkle" size={18} />
              </span>
              <span>
                <span className="block text-[14px] font-semibold">{t("assistant.title")}</span>
                <span className="block text-[12px] opacity-80">{t("assistant.menuSub")}</span>
              </span>
            </button>
            {NAV_GROUPS.map((group, gi) => (
              <div key={group.key}>
                <div className="mb-2 px-1 text-[12px] font-semibold text-faint">{t(`nav.groups.${group.key}`)}</div>
                <div className="grid grid-cols-3 gap-2">
                  {group.items.map((item, i) => {
                    const active = isActive(pathname, item.href);
                    return (
                      <motion.div
                        key={item.href}
                        initial={{ opacity: 0, y: 10, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1, transition: { delay: 0.04 + (gi * 5 + i) * 0.025 } }}
                      >
                        <Link
                          href={item.href}
                          onClick={() => setMoreOpen(false)}
                          aria-current={active ? "page" : undefined}
                          className={`flex h-full flex-col items-center gap-2 rounded-[18px] px-2 py-3.5 text-center text-[12.5px] font-semibold transition-colors ${
                            active ? "bg-ink text-ink-text" : "bg-surface-2 text-text active:bg-surface-hover"
                          }`}
                        >
                          <Icon name={item.icon} size={20} />
                          {t(`nav.items.${item.key}`)}
                        </Link>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            ))}
            <InstallAppEntry variant="menu" onAction={() => setMoreOpen(false)} />
            <Link
              href="/conta"
              onClick={() => setMoreOpen(false)}
              className="flex items-center gap-3 rounded-[18px] bg-surface-2 p-3 text-[13.5px] font-semibold"
            >
              <Icon name="gear" size={18} />
              {t("user.account")}
              <span className="ml-auto text-faint">
                <Icon name="chevron" size={14} />
              </span>
            </Link>
          </div>
        </Modal>
      )}
    </>
  );
}
