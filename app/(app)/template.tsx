"use client";

import { motion } from "motion/react";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

export default function Template({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const openingImport = pathname === "/extrato" && (params.get("importar") === "1" || params.has("pluggyReview"));

  return (
    <motion.div
      initial={openingImport ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
