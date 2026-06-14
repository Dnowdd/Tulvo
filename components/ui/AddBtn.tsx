import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { btnAccent } from "@/lib/ui";

interface AddBtnProps {
  children: ReactNode;
  onClick?: () => void;
}

export function AddBtn({ children, onClick }: AddBtnProps) {
  return (
    <button className={btnAccent} onClick={onClick}>
      <Icon name="plus" size={16} sw={2.1} />
      {children}
    </button>
  );
}
