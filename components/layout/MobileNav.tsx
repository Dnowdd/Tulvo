"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TransactionModal } from "@/components/extrato/TransactionModal";
import type { ShellData } from "@/components/layout/AppShell";
import { NAV, isActive, type NavItem } from "@/components/layout/nav";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";

const PRIMARY = ["/", "/extrato", "/cartoes"];

function TabLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-[11px] font-semibold transition-colors ${
        active ? "text-accent-soft-text" : "text-muted"
      }`}
    >
      <Icon name={item.icon} size={20} sw={active ? 2 : 1.7} />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

export function MobileNav({ data }: { data: ShellData }) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  const primary = PRIMARY.map((href) => NAV.find((item) => item.href === href)!);
  const rest = NAV.filter((item) => !PRIMARY.includes(item.href));
  const restActive = rest.some((item) => isActive(pathname, item.href)) || pathname === "/conta";

  return (
    <>
      <nav
        aria-label="Navegação principal"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-panel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <div className="flex items-stretch px-1">
          <TabLink item={primary[0]} active={isActive(pathname, primary[0].href)} />
          <TabLink item={primary[1]} active={isActive(pathname, primary[1].href)} />
          <div className="flex flex-1 items-center justify-center">
            <button
              aria-label="Adicionar lançamento"
              onClick={() => setAddOpen(true)}
              className="flex size-12 -translate-y-2.5 cursor-pointer items-center justify-center rounded-full bg-accent text-accent-text shadow-[0_6px_18px_-6px_var(--accent)] transition active:scale-95"
            >
              <Icon name="plus" size={22} sw={2.2} />
            </button>
          </div>
          <TabLink item={primary[2]} active={isActive(pathname, primary[2].href)} />
          <button
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            className={`flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-1 py-2 text-[11px] font-semibold transition-colors ${
              restActive ? "text-accent-soft-text" : "text-muted"
            }`}
          >
            <Icon name="dots" size={20} />
            <span>Mais</span>
          </button>
        </div>
      </nav>

      {moreOpen && (
        <Modal title="Menu" onClose={() => setMoreOpen(false)}>
          <div className="grid grid-cols-3 gap-2">
            {[...rest, { href: "/conta", icon: "gear" as const, label: "Minha conta" }].map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center gap-2 rounded-field border px-2 py-3.5 text-center text-[12.5px] font-semibold transition-colors ${
                    active
                      ? "border-transparent bg-accent-soft text-accent-soft-text"
                      : "border-border bg-surface-2 text-text hover:bg-surface-hover"
                  }`}
                >
                  <Icon name={item.icon} size={20} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </Modal>
      )}

      {addOpen && (
        <TransactionModal
          accounts={data.accounts}
          categories={data.categories}
          cards={data.cards}
          cofrinhos={data.cofrinhos}
          ai={data.ai.available}
          onClose={() => setAddOpen(false)}
        />
      )}
    </>
  );
}
