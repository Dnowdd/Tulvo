import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { btnAccent } from "@/lib/ui";

interface AddBtnProps {
  children: ReactNode;
}

export function AddBtn({ children }: AddBtnProps) {
  return (
    <button className={btnAccent}>
      <Icon name="plus" size={16} sw={2.1} />
      {children}
    </button>
  );
}
