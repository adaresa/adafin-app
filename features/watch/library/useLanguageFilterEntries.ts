import type { TFunction } from "i18next";
import { useMemo } from "react";
import type { useLanguageFilters } from "@/hooks/useLanguageFilters";
import {
  type LanguageFilterOption,
  withSelectedLanguages,
} from "@/utils/jellyfin/languageFilters";

export interface LanguageFilterEntry {
  key: string;
  title: string;
  options: LanguageFilterOption[];
  selected: string[];
  set: (languages: string[]) => void;
}

/**
 * The two language filters, described once for the phone's chips and the TV
 * sheet. Empty when the filters are not offered.
 */
export const useLanguageFilterEntries = ({
  languageFilters,
  selectedAudioLanguages,
  setAudioLanguages,
  selectedSubtitleLanguages,
  setSubtitleLanguages,
  t,
}: {
  languageFilters: ReturnType<typeof useLanguageFilters>;
  selectedAudioLanguages: string[];
  setAudioLanguages: (languages: string[]) => void;
  selectedSubtitleLanguages: string[];
  setSubtitleLanguages: (languages: string[]) => void;
  t: TFunction;
}) =>
  useMemo(
    (): LanguageFilterEntry[] =>
      languageFilters.enabled
        ? [
            {
              key: "audioLanguageFilter",
              title: t("library.filters.audio_languages"),
              options: withSelectedLanguages(
                languageFilters.audio,
                selectedAudioLanguages,
              ),
              selected: selectedAudioLanguages,
              set: setAudioLanguages,
            },
            {
              key: "subtitleLanguageFilter",
              title: t("library.filters.subtitle_languages"),
              options: withSelectedLanguages(
                languageFilters.subtitle,
                selectedSubtitleLanguages,
              ),
              selected: selectedSubtitleLanguages,
              set: setSubtitleLanguages,
            },
          ]
        : [],
    [
      languageFilters.enabled,
      languageFilters.audio,
      languageFilters.subtitle,
      selectedAudioLanguages,
      setAudioLanguages,
      selectedSubtitleLanguages,
      setSubtitleLanguages,
      t,
    ],
  );
