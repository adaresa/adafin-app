/**
 * The languages Adafin is shown in. To add one, add its catalogue to
 * `translations/` and `i18n.ts`, then list it here.
 */
export const SHIPPED_LANGUAGES: readonly string[] = ["en"];

export const isShippedLanguage = (language: string): boolean =>
  SHIPPED_LANGUAGES.includes(language);

/** The language to show: the one asked for when it ships, English otherwise. */
export const shippedLanguage = (language: string | null | undefined): string =>
  language && isShippedLanguage(language) ? language : "en";
