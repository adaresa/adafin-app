import type { Href } from "expo-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { tide } from "@/adafin/design/colors";
import { EmptyState } from "@/adafin/design/components/EmptyState";
import { SectionHeader } from "@/adafin/design/components/SectionHeader";
import { TideIcon } from "@/adafin/design/components/TideIcon";
import { TideText } from "@/adafin/design/components/TideText";
import { layout } from "@/adafin/design/space";
import { useDownloadImages } from "@/adafin/downloads/DownloadsScreen";
import { useDownloadsHub } from "@/adafin/downloads/hub";
import { titleCard } from "@/adafin/downloads/presentation";
import { downloadsTitleHref } from "@/adafin/downloads/routes";
import { hasAllWords, rankByTitle } from "./model";
import { ResultRow, ResultSeparator } from "./ResultRow";

const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 110 : 32;

/**
 * Search without a connection (design brief §2): the server cannot be asked,
 * so it says so and searches what is downloaded, both engines, by title. A
 * result opens in Downloads, offline, as a downloaded title always does.
 */
export function OfflineSearch({
  query,
  recent,
  onRecent,
  onOpen,
}: {
  query: string;
  recent: readonly string[];
  onRecent: (text: string) => void;
  onOpen: (href: Href) => void;
}) {
  const { t } = useTranslation();
  const hub = useDownloadsHub();
  const images = useDownloadImages();

  const found = useMemo(() => {
    if (!query) return [];
    return rankByTitle(
      hub.titles.filter((title) => hasAllWords(title.title, query)),
      (title) => title.title,
      query,
    );
  }, [hub.titles, query]);

  return (
    <ScrollView
      style={styles.screen}
      keyboardDismissMode='on-drag'
      keyboardShouldPersistTaps='handled'
      contentInsetAdjustmentBehavior='automatic'
      contentContainerStyle={styles.content}
    >
      <View style={styles.banner}>
        <TideIcon name='offline' size={15} color={tide.text2} />
        <TideText variant='secondary' color='text2' style={styles.bannerText}>
          {t("adafin.search.offline_banner")}
        </TideText>
      </View>

      {query === "" ? (
        recent.length > 0 ? (
          <View>
            <SectionHeader title={t("adafin.search.recent")} first />
            {recent.map((entry) => (
              <Pressable
                key={entry}
                onPress={() => onRecent(entry)}
                style={({ pressed }) => [
                  styles.recent,
                  pressed && styles.pressed,
                ]}
                accessibilityRole='button'
              >
                <TideIcon name='search' size={15} color={tide.text3} />
                <TideText variant='body' numberOfLines={1}>
                  {entry}
                </TideText>
              </Pressable>
            ))}
          </View>
        ) : (
          <EmptyState
            offline
            title={t("adafin.search.offline_title")}
            message={t("adafin.search.offline_message")}
          />
        )
      ) : found.length > 0 ? (
        <View>
          <SectionHeader
            title={t("adafin.shell.downloads")}
            count={String(found.length)}
            first
          />
          {found.map((title, index) => {
            const card = titleCard(t, title, {
              poster:
                title.engine === "chapter"
                  ? images.chapter(title.titleId)
                  : { uri: images.videoPoster(title) },
            });
            return (
              <View key={title.key}>
                {index > 0 ? <ResultSeparator /> : null}
                <ResultRow
                  title={card.title}
                  detail={card.subtitle}
                  icon={card.mediaKind}
                  image={card.poster}
                  onPress={() => onOpen(downloadsTitleHref(title))}
                  accessibilityLabel={card.accessibilityLabel}
                />
              </View>
            );
          })}
        </View>
      ) : (
        <EmptyState
          offline
          title={t("adafin.search.offline_no_results", { query })}
          message={t("adafin.search.offline_message")}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  content: { flexGrow: 1, paddingBottom: BOTTOM_CLEARANCE },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: layout.screenMargin,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: tide.surface,
  },
  bannerText: { flex: 1 },
  recent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 12,
  },
  pressed: { opacity: 0.6 },
});
