import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { Text } from "@/components/common/Text";
import {
  LanguageCard,
  SubtitleResultCard,
} from "@/features/player/SubtitleModalCards";
import { subtitleSearchErrorMessage } from "@/utils/jellyfin/subtitleSearchAccess";
import { COMMON_SUBTITLE_LANGUAGES } from "@/utils/opensubtitles/api";
import { scaleSize } from "@/utils/scaleSize";
import { styles } from "./styles";
import type { TVSubtitleSheet } from "./useTVSubtitleSheet";

const DISPLAY_LANGUAGES = COMMON_SUBTITLE_LANGUAGES.slice(0, 16);

/** A language row, the search results and the downloads they start. */
export function SubtitleDownloadTab({ sheet }: { sheet: TVSubtitleSheet }) {
  const { t } = useTranslation();
  const {
    selectedLanguage,
    handleLanguageSelect,
    hasOpenSubtitlesApiKey,
    isSearching,
    searchError,
    searchResults,
    downloadingId,
    handleDownload,
  } = sheet;

  return (
    <>
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { fontSize: scaleSize(14) }]}>
          {t("player.language") || "Language"}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.languageScroll}
          contentContainerStyle={styles.languageScrollContent}
        >
          {DISPLAY_LANGUAGES.map((lang, index) => (
            <LanguageCard
              key={lang.code}
              code={lang.code}
              name={lang.name}
              selected={selectedLanguage === lang.code}
              hasTVPreferredFocus={
                index === 0 && (!searchResults || searchResults.length === 0)
              }
              onPress={() => handleLanguageSelect(lang.code)}
            />
          ))}
        </ScrollView>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { fontSize: scaleSize(14) }]}>
          {t("player.results") || "Results"}
          {searchResults && ` (${searchResults.length})`}
        </Text>

        {isSearching && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size='small' color='#fff' />
          </View>
        )}

        {searchError && !isSearching && (
          <View style={styles.errorContainer}>
            <Ionicons
              name='alert-circle-outline'
              size={scaleSize(32)}
              color='rgba(255,100,100,0.8)'
            />
            <Text style={[styles.errorText, { fontSize: scaleSize(16) }]}>
              {t("player.search_failed") || "Search failed"}
            </Text>
            <Text style={[styles.errorHint, { fontSize: scaleSize(13) }]}>
              {subtitleSearchErrorMessage(
                searchError,
                hasOpenSubtitlesApiKey,
                t,
              )}
            </Text>
          </View>
        )}

        {searchResults &&
          searchResults.length === 0 &&
          !isSearching &&
          !searchError && (
            <View style={styles.emptyContainer}>
              <Ionicons
                name='document-text-outline'
                size={scaleSize(32)}
                color='rgba(255,255,255,0.4)'
              />
              <Text style={[styles.emptyText, { fontSize: scaleSize(14) }]}>
                {t("player.no_subtitles_found") || "No subtitles found"}
              </Text>
            </View>
          )}

        {searchResults && searchResults.length > 0 && !isSearching && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.resultsScroll}
            contentContainerStyle={styles.resultsScrollContent}
          >
            {searchResults.map((result, index) => (
              <SubtitleResultCard
                key={result.id}
                result={result}
                hasTVPreferredFocus={index === 0}
                isDownloading={downloadingId === result.id}
                dimmed={downloadingId !== null && downloadingId !== result.id}
                onPress={() => handleDownload(result)}
              />
            ))}
          </ScrollView>
        )}
      </View>

      {/* Without a key there is no client-side fallback */}
      {!hasOpenSubtitlesApiKey && (
        <View style={styles.apiKeyHint}>
          <Ionicons
            name='information-circle-outline'
            size={scaleSize(16)}
            color='rgba(255,255,255,0.4)'
          />
          <Text style={[styles.apiKeyHintText, { fontSize: scaleSize(12) }]}>
            {t("player.add_opensubtitles_key_hint") ||
              "Add OpenSubtitles API key in settings for client-side fallback"}
          </Text>
        </View>
      )}
    </>
  );
}
