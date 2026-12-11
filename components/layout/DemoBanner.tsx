"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function DemoBanner() {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  const createAccount = async () => {
    setLeaving(true);
    await authClient.signOut();
    router.push("/login?modo=cadastro");
    router.refresh();
  };

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-accent px-4 py-2 text-center text-[13px] text-accent-text">
      <span>Você está numa conta de demonstração com dados fictícios. Pode mexer à vontade.</span>
      <button
        type="button"
        onClick={createAccount}
        disabled={leaving}
        className="cursor-pointer font-bold underline underline-offset-2 disabled:opacity-70"
      >
        {leaving ? "Saindo…" : "Criar minha conta"}
      </button>
    </div>
  );
}
