import type { CultureDto } from "@jellyfin/sdk/lib/generated-client";
import type { TFunction } from "i18next";
import type { TVOptionItem } from "@/components/tv";

/** The server's cultures as options, the one with `selectedLanguage` selected. */
export const cultureChoices = (
  t: TFunction,
  cultures: CultureDto[],
  selectedLanguage: string | null | undefined,
): TVOptionItem<CultureDto | null>[] =>
  cultures.map((culture) => ({
    label:
      culture.DisplayName ||
      culture.ThreeLetterISOLanguageName ||
      t("home.settings.subtitles.unknown_language"),
    value: culture,
    selected:
      selectedLanguage !== undefined &&
      culture.ThreeLetterISOLanguageName === selectedLanguage,
  }));
