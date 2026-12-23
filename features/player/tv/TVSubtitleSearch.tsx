import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { TVOptionList } from "@/components/tv/TVOptionList";
import { TVText } from "@/components/tv/TVText";
import { tide } from "@/design/colors";
import type { SubtitleSearchResult } from "@/hooks/useRemoteSubtitles";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import { COMMON_SUBTITLE_LANGUAGES } from "@/utils/opensubtitles/api";
import { scaleSize } from "@/utils/scaleSize";
import type { useTVSubtitleSearch } from "./useTVSubtitleSearch";

/** In a side panel: subtitles found online, best first, and the language to look in. */
export function TVSubtitleSearch({
  search: {
    language,
    setLanguage,
    searching,
    results,
    downloading,
    download,
    error,
  },
  languageName,
  choosingLanguage,
  setChoosingLanguage,
}: {
  search: ReturnType<typeof useTVSubtitleSearch>;
  languageName: string;
  /** The list of languages stands in the panel instead. */
  choosingLanguage: boolean;
  setChoosingLanguage: (choosing: boolean) => void;
}) {
  const { t } = useTranslation();

  if (downloading) {
    return (
      <View style={styles.note}>
        <ActivityIndicator size='large' color={tide.text} />
        <TVText color='text2' numberOfLines={2} style={styles.centred}>
          {downloading.name}
        </TVText>
      </View>
    );
  }

  if (choosingLanguage) {
    return (
      <TVOptionList
        key='languages'
        options={COMMON_SUBTITLE_LANGUAGES.map(({ code, name }) => ({
          label: name,
          value: code,
          selected: code === language,
        }))}
        onPick={({ value }) => {
          setLanguage(value);
          setChoosingLanguage(false);
        }}
      />
    );
  }

  const options: TVOptionItem<SubtitleSearchResult | null>[] = [
    {
      icon: "language",
      label: t("player.language"),
      detail: languageName,
      value: null,
      selected: false,
    },
    ...(searching ? [] : results).map((result) => ({
      label: result.name,
      sublabel: [
        result.isHashMatch && t("player.hash_match"),
        result.providerName,
        result.format.toUpperCase(),
      ]
        .filter(Boolean)
        .join(" · "),
      value: result,
      selected: false,
    })),
  ];

  return (
    <>
      {searching ? (
        <ActivityIndicator size='large' color={tide.text} />
      ) : error || results.length === 0 ? (
        <View style={styles.words}>
          <TVText color={error ? "waiting" : "text2"}>
            {error ?? t("player.no_subtitles_found")}
          </TVText>
        </View>
      ) : null}
      <TVOptionList
        // Mounted anew with the results, to start on the best of them.
        key={`${language} ${searching}`}
        options={options}
        startAt={options.length > 1 ? 1 : 0}
        onPick={({ value }) => {
          if (value) void download(value);
          else setChoosingLanguage(true);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  note: {
    alignItems: "center",
    gap: scaleSize(24),
    paddingTop: scaleSize(160),
    paddingHorizontal: scaleSize(56),
  },
  centred: { textAlign: "center" },
  words: {
    paddingHorizontal: scaleSize(56),
    paddingBottom: scaleSize(24),
  },
});
