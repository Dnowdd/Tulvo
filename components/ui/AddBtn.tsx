import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

interface AddBtnProps {
  children: ReactNode;
}

export function AddBtn({ children }: AddBtnProps) {
  return (
    <button className="mf-btn accent">
      <Icon name="plus" size={16} sw={2.1} />
      {children}
    </button>
  );
}
