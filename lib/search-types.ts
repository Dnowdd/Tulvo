import type { IconName } from "@/components/ui/Icon";

export interface SearchResult {
  id: string;
  icon: IconName;
  title: string;
  sub: string;
  href: string;
}
