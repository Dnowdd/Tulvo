import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { label, link } from "@/lib/ui";

interface CardLabelProps {
  children: ReactNode;
  action?: string;
  href?: string;
  icon?: ReactNode;
}

export function CardLabel({ children, action, href, icon }: CardLabelProps) {
  return (
    <div className="mb-4 flex min-h-8 items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2.5">
        {icon && (
          <span className="flex size-8 flex-none items-center justify-center rounded-full bg-surface-2 text-muted">
            {icon}
          </span>
        )}
        <span className={`${label} truncate`}>{children}</span>
      </span>
      {action && href && (
        <Link className={`${link} bg-surface-2`} href={href}>
          {action}
          <Icon name="chevron" size={12} sw={2.2} />
        </Link>
      )}
    </div>
  );
}
