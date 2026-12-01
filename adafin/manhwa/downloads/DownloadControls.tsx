import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import type { Chapter } from "@/adafin/manhwa/api/chapters";
import { Neutral } from "@/adafin/manhwa/library/styles";
import { Text } from "@/components/common/Text";
import { Colors } from "@/constants/Colors";
import { type DownloadStatus, downloadStatus } from "./downloadIndex";
import type { SeriesRef } from "./downloads";
import { useDownloadEngineState, useDownloadRecord } from "./useDownloads";

const TARGET = 44;
const RING = 22;
const STROKE = 2.5;

const styles = StyleSheet.create({
  button: {
    width: TARGET,
    height: TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  stale: { fontSize: 12, color: Colors.primaryLightRGB, marginRight: 2 },
  row: { flexDirection: "row", alignItems: "center" },
});

/** A ring filling with the share of pages saved; empty while it waits. */
export const ProgressRing: React.FC<{ fraction: number; size?: number }> = ({
  fraction,
  size = RING,
}) => {
  const radius = (size - STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const share = Math.min(1, Math.max(0, fraction));
  return (
    <Svg width={size} height={size}>
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        stroke={Neutral.n700}
        strokeWidth={STROKE}
        fill='none'
      />
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        stroke='white'
        strokeWidth={STROKE}
        fill='none'
        strokeDasharray={`${circumference} ${circumference}`}
        strokeDashoffset={circumference * (1 - share)}
        strokeLinecap='round'
        rotation={-90}
        origin={`${size / 2}, ${size / 2}`}
      />
    </Svg>
  );
};

/** The icon for a download state (app-v1-spec §2.4): arrow, ring, check, retry. */
export const DownloadIndicator: React.FC<{
  status: DownloadStatus;
  fraction?: number;
}> = ({ status, fraction = 0 }) => {
  switch (status) {
    case "downloading":
      return <ProgressRing fraction={fraction} />;
    case "queued":
      return <ProgressRing fraction={0} />;
    case "failed":
      return <Ionicons name='refresh-circle' size={24} color='#f87171' />;
    case "complete":
      return (
        <Ionicons name='checkmark-circle' size={24} color={Colors.primary} />
      );
    case "stale":
      return (
        <Ionicons name='sync-circle' size={24} color={Colors.primaryLightRGB} />
      );
    default:
      return (
        <Ionicons
          name='arrow-down-circle-outline'
          size={24}
          color={Neutral.n400}
        />
      );
  }
};

/**
 * The trailing control of a chapter row: tap to download; on a queued,
 * failed or downloaded chapter, tap for its menu (cancel, retry, remove).
 */
export const ChapterDownloadButton: React.FC<{
  series: SeriesRef;
  chapter: Chapter;
  onPress: (series: SeriesRef, chapter: Chapter) => void;
}> = ({ series, chapter, onPress }) => {
  const { t } = useTranslation();
  const record = useDownloadRecord(chapter.id);
  const { progress } = useDownloadEngineState();
  const status = downloadStatus(record);
  const live = progress(chapter.id);
  const fraction = live && live.total > 0 ? live.done / live.total : 0;
  const label =
    status === "none"
      ? t("adafin.downloads.download_chapter")
      : t(`adafin.downloads.status.${status}`);
  return (
    <View style={styles.row}>
      {status === "stale" ? (
        <Text style={styles.stale}>{t("adafin.downloads.status.stale")}</Text>
      ) : null}
      <Pressable
        onPress={() => onPress(series, chapter)}
        accessibilityRole='button'
        accessibilityLabel={label}
        accessibilityValue={
          live
            ? {
                text: t("adafin.downloads.page_progress", {
                  done: live.done,
                  total: live.total,
                }),
              }
            : { text: "" }
        }
        hitSlop={4}
        style={({ pressed }) => [styles.button, { opacity: pressed ? 0.5 : 1 }]}
      >
        <DownloadIndicator status={status} fraction={fraction} />
      </Pressable>
    </View>
  );
};
