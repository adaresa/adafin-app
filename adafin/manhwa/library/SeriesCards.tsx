import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import type { LibrarySeries } from "@/adafin/manhwa/api/library";
import { Text } from "@/components/common/Text";
import { Colors } from "@/constants/Colors";
import { CoverImage } from "./CoverImage";
import { manhwaStyles, Neutral } from "./styles";

const styles = StyleSheet.create({
  badge: {
    position: "absolute",
    top: 6,
    right: 6,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: Colors.primary,
  },
  badgeText: { fontSize: 12, fontWeight: "600" },
  downloaded: {
    position: "absolute",
    bottom: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: "rgba(0,0,0,0.7)",
  },
  track: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: Neutral.n700,
  },
  fill: { height: 4, backgroundColor: Colors.primary },
});

const NewBadge: React.FC<{ count: number }> = ({ count }) => {
  const { t } = useTranslation();
  if (count <= 0) return null;
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>
        {t("adafin.manhwa.new_count", { count })}
      </Text>
    </View>
  );
};

/** How many of the series' chapters are on this device. */
const DownloadedBadge: React.FC<{ count: number }> = ({ count }) => {
  const { t } = useTranslation();
  if (count <= 0) return null;
  const label = t("adafin.downloads.downloaded_count", { count });
  return (
    <View style={styles.downloaded} accessible accessibilityLabel={label}>
      <Ionicons name='arrow-down-circle' size={14} color='white' />
      <Text style={styles.badgeText}>{count}</Text>
    </View>
  );
};

/**
 * A grid cell: cover, title, "X of Y chapters read" (app-v1-spec §2.3). The
 * grid hands it its width, so a cell never sizes itself from its cover.
 * Offline, the caption counts the downloaded chapters instead.
 */
export const SeriesCard: React.FC<{
  series: LibrarySeries;
  width: number;
  onPress: () => void;
  /** Chapters of this series on the device. */
  downloaded?: number;
  offline?: boolean;
}> = ({ series, width, onPress, downloaded = 0, offline }) => {
  const { t } = useTranslation();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole='button'
      accessibilityLabel={series.title}
      style={({ pressed }) => ({ width, opacity: pressed ? 0.7 : 1 })}
    >
      <View>
        <CoverImage uri={series.coverUrl} title={series.title} />
        <NewBadge count={series.newChapters.length} />
        {offline ? null : <DownloadedBadge count={downloaded} />}
      </View>
      <Text style={manhwaStyles.cardTitle} numberOfLines={2}>
        {series.title}
      </Text>
      <Text style={manhwaStyles.caption} numberOfLines={1}>
        {offline
          ? t("adafin.downloads.downloaded_count", { count: downloaded })
          : series.progressUnavailable
            ? t("adafin.manhwa.progress_unavailable")
            : t("adafin.manhwa.chapters_read", {
                read: series.read,
                count: series.chapters,
              })}
      </Text>
    </Pressable>
  );
};

/** A Continue Reading card: cover, title, "Resume · Chapter N", page bar. */
export const ContinueCard: React.FC<{
  series: LibrarySeries;
  width: number;
  onPress: () => void;
}> = ({ series, width, onPress }) => {
  const { t } = useTranslation();
  const resume = series.resume;
  const fraction =
    resume && resume.pages > 0
      ? Math.min(1, Math.max(0, resume.page / resume.pages))
      : 0;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole='button'
      accessibilityLabel={series.title}
      style={({ pressed }) => ({ width, opacity: pressed ? 0.7 : 1 })}
    >
      <View>
        <CoverImage uri={series.coverUrl} title={series.title} />
        <NewBadge count={series.newChapters.length} />
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${fraction * 100}%` }]} />
        </View>
      </View>
      <Text style={manhwaStyles.cardTitle} numberOfLines={1}>
        {series.title}
      </Text>
      {resume ? (
        <Text style={manhwaStyles.caption} numberOfLines={1}>
          {t("adafin.manhwa.resume_chapter", { number: resume.number })}
        </Text>
      ) : null}
    </Pressable>
  );
};
