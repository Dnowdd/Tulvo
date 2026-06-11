import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { label, link } from "@/lib/ui";

interface CardLabelProps {
  children: ReactNode;
  action?: string;
  href?: string;
}

export function CardLabel({ children, action, href }: CardLabelProps) {
  return (
    <div className="mb-4 flex items-center justify-between">
      <span className={label}>{children}</span>
      {action &&
        (href ? (
          <Link className={link} href={href}>
            {action}
            <Icon name="chevron" size={12} sw={2} />
          </Link>
        ) : (
          <button className={link}>
            {action}
            <Icon name="chevron" size={12} sw={2} />
          </button>
        ))}
    </div>
  );
}
