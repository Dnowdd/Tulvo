import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { LOCALE_COOKIE, isLocale, matchLocale, type Locale } from "@/i18n/config";

const loaders = {
  "pt-BR": () => import("@/messages/pt-BR"),
  "en-US": () => import("@/messages/en-US"),
} satisfies Record<Locale, unknown>;

export async function resolveLocale(): Promise<Locale> {
  const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(fromCookie)) return fromCookie;
  return matchLocale((await headers()).get("accept-language"));
}

export default getRequestConfig(async ({ locale: override }) => {
  const locale = isLocale(override) ? override : await resolveLocale();
  return {
    locale,
    messages: (await loaders[locale]()).default,
    timeZone: "America/Sao_Paulo",
  };
});
