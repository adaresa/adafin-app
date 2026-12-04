import { getLocales } from "expo-localization";
// Imported bare so the catalogues `@/i18n` loads stay out.
import i18next from "i18next";
// Not the barrel: it pulls MMKV and SecureStore in behind it.
import { isUrlForBaseUrl } from "@/utils/customHeaders/urlMatching";

/** Jellyfin 12 localizes its answers from this header; older servers ignore it. */
export const ACCEPT_LANGUAGE_HEADER = "Accept-Language";

/**
 * One tag, never a weighted list: mpv takes its headers as one comma-separated
 * list with no escape, so a comma would break every stream request.
 */
const LANGUAGE_TAG = /^[a-z]{2,8}(-[a-z0-9]{1,8})*$/i;

const asLanguageTag = (value: string | null | undefined): string | undefined =>
  value && LANGUAGE_TAG.test(value) ? value : undefined;

/** The app's language, else the device's; undefined sends no header. */
export const resolveAcceptLanguage = (
  appLanguage: string | null | undefined,
  getDeviceLanguage: () => string | null | undefined,
): string | undefined =>
  asLanguageTag(appLanguage) ?? asLanguageTag(getDeviceLanguage());

/** Read per request, so a language change applies without a new `Api`. */
export const getAcceptLanguage = (): string | undefined =>
  // A device may report no locale; a throw here would fail the request.
  resolveAcceptLanguage(i18next.language, () => getLocales()[0]?.languageTag);

/**
 * `headers` plus the language header. One already there, in any case, wins:
 * a plain object would otherwise send both spellings.
 */
export const withAcceptLanguage = (
  headers: Record<string, string>,
  language: string | undefined,
): Record<string, string> => {
  if (!language) return headers;

  const name = ACCEPT_LANGUAGE_HEADER.toLowerCase();
  if (Object.keys(headers).some((key) => key.toLowerCase() === name)) {
    return headers;
  }
  return { [ACCEPT_LANGUAGE_HEADER]: language, ...headers };
};

/** For a player's headers: only when the server serves `url`, not another host. */
export const withAcceptLanguageForUrl = (
  headers: Record<string, string>,
  url: string | null | undefined,
  serverUrl: string | null | undefined,
): Record<string, string> =>
  url && serverUrl && isUrlForBaseUrl(url, serverUrl)
    ? withAcceptLanguage(headers, getAcceptLanguage())
    : headers;
