import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

interface CardLabelProps {
  children: ReactNode;
  action?: string;
  href?: string;
}

export function CardLabel({ children, action, href }: CardLabelProps) {
  return (
    <div className="mf-clabel">
      <span className="mf-label">{children}</span>
      {action &&
        (href ? (
          <Link className="mf-link" href={href}>
            {action}
            <Icon name="chevron" size={12} sw={2} />
          </Link>
        ) : (
          <button className="mf-link">
            {action}
            <Icon name="chevron" size={12} sw={2} />
          </button>
        ))}
    </div>
  );
}
