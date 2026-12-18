"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { defaultTheme, themeVars, type ThemeMode } from "@/lib/theme";

interface ThemeContextValue {
  mode: ThemeMode;
  toggleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function subscribe(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const storedMode = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem("mf-theme"),
    () => null,
  );
  const [override, setOverride] = useState<ThemeMode | null>(null);
  const mode: ThemeMode = override ?? (storedMode === "dark" ? "dark" : defaultTheme.mode);

  const toggleMode = () => {
    const next = mode === "dark" ? "light" : "dark";
    localStorage.setItem("mf-theme", next);
    setOverride(next);
  };

  const vars = useMemo(() => themeVars({ ...defaultTheme, mode }), [mode]);

  useEffect(() => {
    const root = document.documentElement;
    for (const [key, value] of Object.entries(vars)) {
      root.style.setProperty(key, value);
    }
    root.style.colorScheme = mode;
  }, [vars, mode]);

  return (
    <ThemeContext.Provider value={{ mode, toggleMode }}>
      <div
        className="h-full bg-bg font-ui text-text antialiased transition-colors duration-400 selection:bg-accent-soft selection:text-accent-soft-text"
        style={{ ...vars, colorScheme: mode } as CSSProperties}
      >
        {children}
      </div>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
