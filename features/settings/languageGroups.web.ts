import type { CultureDto } from "@jellyfin/sdk/lib/generated-client";
import type { OptionGroup, RadioOption } from "@/components/PlatformDropdown";

const COMMON = ["en", "es", "fr", "de", "it", "pt", "ja", "ko", "zh"];

/**
 * What isn't a language, the chosen one, the browser's own and the common ones,
 * then all the others: a server knows almost five hundred.
 */
export const languageGroups = (
  options: RadioOption<string>[],
  cultures: CultureDto[],
): OptionGroup[] => {
  const known = new Set(cultures.map((c) => c.ThreeLetterISOLanguageName));
  const likely = [
    ...navigator.languages.map((tag) => tag.split("-")[0].toLowerCase()),
    ...COMMON,
  ].map(
    (code) =>
      cultures.find((c) => c.TwoLetterISOLanguageName === code)
        ?.ThreeLetterISOLanguageName,
  );
  const first = new Set([
    ...options.filter(({ value }) => !known.has(value)),
    ...options.filter(({ selected }) => selected),
    ...likely.flatMap(
      (code) => options.find(({ value }) => code && value === code) ?? [],
    ),
  ]);
  return [
    { options: [...first] },
    { options: options.filter((option) => !first.has(option)) },
  ];
};
