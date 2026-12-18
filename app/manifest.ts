import type { MetadataRoute } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { APP_NAME } from "@/lib/brand";
import { BRAND_VIOLET, LIGHT_BACKGROUND } from "@/lib/pwa";

const shortcutIcon = [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }];

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const [locale, t] = await Promise.all([getLocale(), getTranslations("common.pwa")]);
  return {
    id: "/",
    name: APP_NAME,
    short_name: APP_NAME,
    description: t("description"),
    lang: locale,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: LIGHT_BACKGROUND,
    theme_color: BRAND_VIOLET,
    categories: ["finance", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: t("shortcuts.add"), short_name: t("shortcuts.addShort"), url: "/?add=1", icons: shortcutIcon },
      { name: t("shortcuts.statement"), url: "/extrato", icons: shortcutIcon },
      { name: t("shortcuts.bills"), url: "/contas-a-pagar", icons: shortcutIcon },
    ],
  };
}
