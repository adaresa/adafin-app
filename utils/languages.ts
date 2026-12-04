// To add one, add its catalogue to `translations/` and `i18n.ts` first.
const SHIPPED_LANGUAGES: readonly string[] = ["en"];

export const isShippedLanguage = (language: string): boolean =>
  SHIPPED_LANGUAGES.includes(language);

export const shippedLanguage = (language: string | null | undefined): string =>
  language && isShippedLanguage(language) ? language : "en";
