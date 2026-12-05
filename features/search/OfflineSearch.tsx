import type { Href } from "expo-router";
import { type ReactNode, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  Animated,
  Platform,
  Pressable,
  type ScrollViewProps,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/design/colors";
import { EmptyState } from "@/design/components/EmptyState";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { useDownloadImages } from "@/features/downloads/DownloadsScreen";
import { useDownloadsHub } from "@/features/downloads/hub";
import { titleCard } from "@/features/downloads/presentation";
import { downloadsTitleHref } from "@/features/downloads/routes";
import { hasAllWords, rankByTitle } from "./model";
import { ResultRow, ResultSeparator } from "./ResultRow";

const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 110 : 32;

// A result opens in Downloads, offline, as a downloaded title always does.
export function OfflineSearch({
  top,
  onScroll,
  query,
  recent,
  onRecent,
  onOpen,
}: {
  /** The tab's header and field. */
  top: ReactNode;
  onScroll: ScrollViewProps["onScroll"];
  query: string;
  recent: readonly string[];
  onRecent: (text: string) => void;
  onOpen: (href: Href) => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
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
    <Animated.ScrollView
      onScroll={onScroll}
      scrollEventThrottle={16}
      style={styles.screen}
      keyboardDismissMode='on-drag'
      keyboardShouldPersistTaps='handled'
      contentInsetAdjustmentBehavior='never'
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + BOTTOM_CLEARANCE },
      ]}
    >
      {top}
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
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  content: { flexGrow: 1 },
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
