/**
 * The languages AdaFin is shown in. Upstream's other catalogues stay in the
 * repository so Crowdin updates keep merging, but they still say "Streamyfin",
 * so they are not offered or followed from the device. Add a language here
 * once its strings are renamed (FORK.md, "Languages").
 */
export const SHIPPED_LANGUAGES: readonly string[] = ["en"];

export const isShippedLanguage = (language: string): boolean =>
  SHIPPED_LANGUAGES.includes(language);

/** The language to show: the one asked for when it ships, English otherwise. */
export const shippedLanguage = (language: string | null | undefined): string =>
  language && isShippedLanguage(language) ? language : "en";
