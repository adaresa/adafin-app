import { BlurView } from "expo-blur";
import { useTranslation } from "react-i18next";
import { Animated, TVFocusGuideView, View } from "react-native";
import { Text } from "@/components/common/Text";
import { TVTabButton } from "@/components/tv";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { SubtitleDownloadTab } from "@/features/player/subtitleModal/SubtitleDownloadTab";
import { SubtitleSettingsTab } from "@/features/player/subtitleModal/SubtitleSettingsTab";
import { SubtitleTracksTab } from "@/features/player/subtitleModal/SubtitleTracksTab";
import { styles } from "@/features/player/subtitleModal/styles";
import { useTVSubtitleSheet } from "@/features/player/subtitleModal/useTVSubtitleSheet";

export default function TVSubtitleModal() {
  const { t } = useTranslation();
  const typography = useScaledTVTypography();
  const sheet = useTVSubtitleSheet();
  const {
    modalState,
    activeTab,
    setActiveTab,
    isTabContentReady,
    overlayOpacity,
    sheetTranslateY,
  } = sheet;

  if (!modalState) {
    return null;
  }

  return (
    <Animated.View style={[styles.overlay, { opacity: overlayOpacity }]}>
      <Animated.View
        style={[
          styles.sheetContainer,
          { transform: [{ translateY: sheetTranslateY }] },
        ]}
      >
        <BlurView intensity={90} tint='dark' style={styles.blurContainer}>
          <TVFocusGuideView
            autoFocus
            trapFocusUp
            trapFocusDown
            trapFocusLeft
            trapFocusRight
            style={styles.content}
          >
            <View style={styles.header}>
              <Text style={[styles.title, { fontSize: typography.heading }]}>
                {t("item_card.subtitles.label") || "Subtitles"}
              </Text>

              <View style={styles.tabRow}>
                <TVTabButton
                  label={t("item_card.subtitles.tracks") || "Tracks"}
                  active={activeTab === "tracks"}
                  onSelect={() => setActiveTab("tracks")}
                />
                <TVTabButton
                  label={t("player.download") || "Download"}
                  active={activeTab === "download"}
                  onSelect={() => setActiveTab("download")}
                />
                <TVTabButton
                  label={t("player.settings") || "Settings"}
                  active={activeTab === "settings"}
                  onSelect={() => setActiveTab("settings")}
                />
              </View>
            </View>

            {activeTab === "tracks" && isTabContentReady && (
              <SubtitleTracksTab sheet={sheet} />
            )}
            {activeTab === "download" && isTabContentReady && (
              <SubtitleDownloadTab sheet={sheet} />
            )}
            {activeTab === "settings" && isTabContentReady && (
              <SubtitleSettingsTab sheet={sheet} />
            )}
          </TVFocusGuideView>
        </BlurView>
      </Animated.View>
    </Animated.View>
  );
}
