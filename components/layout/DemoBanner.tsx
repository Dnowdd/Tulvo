"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { motion } from "motion/react";
import { authClient } from "@/lib/auth-client";

export function DemoBanner() {
  const t = useTranslations("shell.demo");
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  const createAccount = async () => {
    setLeaving(true);
    await authClient.signOut();
    router.push("/login?modo=cadastro");
    router.refresh();
  };

  return (
    <motion.div
      data-demo-banner
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      className="mx-3 mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 rounded-[18px] bg-accent-soft px-4 py-2.5 text-center text-[13px] text-accent-soft-text md:mx-6 lg:mx-8"
    >
      <span className="opacity-85">{t("message")}</span>
      <button
        type="button"
        onClick={createAccount}
        disabled={leaving}
        className="cursor-pointer rounded-full bg-accent px-3 py-1 text-[12.5px] font-semibold text-accent-text transition hover:brightness-110 disabled:opacity-70"
      >
        {leaving ? t("leaving") : t("createAccount")}
      </button>
    </motion.div>
  );
}
