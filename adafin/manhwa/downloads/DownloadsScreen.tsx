import { Ionicons } from "@expo/vector-icons";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { manhwaSeriesHref } from "@/adafin/manhwa/library/navigation";
import { manhwaStyles, Neutral } from "@/adafin/manhwa/library/styles";
import { queuedProgress } from "@/adafin/manhwa/progress/progressSync";
import { Text } from "@/components/common/Text";
import { Colors } from "@/constants/Colors";
import useRouter from "@/hooks/useAppRouter";
import { expoChapterFiles } from "./chapterFiles";
import { DownloadIndicator } from "./DownloadControls";
import {
  type DownloadRecord,
  downloadStatus,
  seriesDownloads,
} from "./downloadIndex";
import {
  downloadSettingsAtom,
  isChapterRead,
  removeDownload,
  removeDownloads,
  retryAllDownloads,
  retryDownload,
  setDownloadSettings,
} from "./downloads";
import { formatBytes } from "./selection";
import { useDownloadEngineState, useDownloadRecords } from "./useDownloads";

const PADDING = 16;

const styles = StyleSheet.create({
  section: { marginTop: 28 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: PADDING,
    marginBottom: 4,
  },
  card: {
    marginHorizontal: PADDING,
    marginTop: 8,
    padding: 16,
    borderRadius: 12,
    backgroundColor: Neutral.n800,
  },
  used: { fontSize: 20, fontWeight: "700" },
  free: { fontSize: 14, color: Neutral.n400, marginTop: 4 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingLeft: PADDING,
    paddingRight: 6,
  },
  rowText: { flex: 1, paddingVertical: 10 },
  rowTitle: { fontSize: 16 },
  rowDetail: { fontSize: 13, color: Neutral.n400, marginTop: 2 },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Neutral.n700,
    marginLeft: PADDING,
  },
  blocker: {
    fontSize: 14,
    color: Colors.primaryLightRGB,
    paddingHorizontal: PADDING,
    marginBottom: 4,
  },
  textButton: { paddingHorizontal: 8, minHeight: 44, justifyContent: "center" },
  textButtonLabel: { fontSize: 15, color: Colors.primaryLightRGB },
  destructive: { fontSize: 16, color: "#f87171" },
  setting: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: PADDING,
    paddingVertical: 12,
    gap: 12,
  },
  empty: {
    color: Neutral.n400,
    paddingHorizontal: PADDING,
    marginTop: 8,
    lineHeight: 20,
  },
});

const IconButton: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  color?: string;
}> = ({ icon, label, onPress, color = Neutral.n400 }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole='button'
    accessibilityLabel={label}
    style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.5 : 1 }]}
  >
    <Ionicons name={icon} size={22} color={color} />
  </Pressable>
);

const TextButton: React.FC<{ label: string; onPress: () => void }> = ({
  label,
  onPress,
}) => (
  <Pressable
    onPress={onPress}
    accessibilityRole='button'
    style={({ pressed }) => [styles.textButton, { opacity: pressed ? 0.5 : 1 }]}
  >
    <Text style={styles.textButtonLabel}>{label}</Text>
  </Pressable>
);

// The question goes in the message: Android cuts an alert's title at two
// lines, and these name a title.
const confirm = (
  question: string,
  confirmLabel: string,
  cancelLabel: string,
  run: () => void,
) =>
  Alert.alert("", question, [
    { text: cancelLabel, style: "cancel" },
    { text: confirmLabel, style: "destructive", onPress: run },
  ]);

/**
 * Manhwa → Downloads (app-v1-spec §2.6): space used and free, the queue with
 * pause, resume, retry and remove, the downloads by title, and the settings.
 */
export const DownloadsScreen: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const records = useDownloadRecords();
  const { blocker, progress } = useDownloadEngineState();
  const settings = useAtomValue(downloadSettingsAtom);

  const queue = useMemo(
    () =>
      records
        .filter((record) => record.job)
        .sort(
          (a, b) =>
            Date.parse(a.job?.queuedAt ?? "") -
            Date.parse(b.job?.queuedAt ?? ""),
        ),
    [records],
  );
  const bySeries = useMemo(
    () => seriesDownloads(records).filter((entry) => entry.downloaded > 0),
    [records],
  );
  const used = bySeries.reduce((sum, entry) => sum + entry.sizeBytes, 0);
  const free = expoChapterFiles.freeBytes();
  const hasFailed = queue.some((record) => record.job?.state === "failed");
  const remove = t("adafin.downloads.remove");
  const cancel = t("adafin.downloads.cancel");

  const queueDetail = (record: DownloadRecord): string => {
    const status = downloadStatus(record);
    if (record.job?.state === "failed") {
      return t(`adafin.downloads.failure.${record.job.reason ?? "failed"}`);
    }
    const live = progress(record.bookId);
    if (live) {
      return t("adafin.downloads.page_progress", {
        done: live.done,
        total: live.total,
      });
    }
    if (blocker) return t(`adafin.downloads.blocker.${blocker}`);
    return t(
      `adafin.downloads.status.${status === "stale" ? "queued" : status}`,
    );
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior='automatic'
      contentContainerStyle={{
        paddingBottom: insets.bottom + 100,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      <View style={styles.card}>
        <Text style={styles.used}>
          {t("adafin.downloads.space_used", { size: formatBytes(used) })}
        </Text>
        <Text style={styles.free}>
          {t("adafin.downloads.space_free", { size: formatBytes(free) })}
        </Text>
      </View>

      {queue.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text
              style={[manhwaStyles.sectionTitle, { marginBottom: 0 }]}
              accessibilityRole='header'
            >
              {t("adafin.downloads.queue")}
            </Text>
            <View style={{ flexDirection: "row" }}>
              {hasFailed ? (
                <TextButton
                  label={t("adafin.downloads.retry_failed")}
                  onPress={retryAllDownloads}
                />
              ) : null}
              <TextButton
                label={
                  settings.paused
                    ? t("adafin.downloads.resume_all")
                    : t("adafin.downloads.pause_all")
                }
                onPress={() =>
                  setDownloadSettings({ paused: !settings.paused })
                }
              />
            </View>
          </View>
          {blocker ? (
            <Text style={styles.blocker}>
              {t(`adafin.downloads.blocker.${blocker}`)}
            </Text>
          ) : null}
          {queue.map((record, index) => {
            const live = progress(record.bookId);
            const failed = record.job?.state === "failed";
            return (
              <View key={record.bookId}>
                {index > 0 ? <View style={styles.separator} /> : null}
                <View style={styles.row}>
                  <View style={{ marginRight: 12 }}>
                    <DownloadIndicator
                      status={
                        failed
                          ? "failed"
                          : record.job?.state === "downloading"
                            ? "downloading"
                            : "queued"
                      }
                      fraction={live?.total ? live.done / live.total : 0}
                    />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {record.seriesTitle}
                    </Text>
                    <Text style={styles.rowDetail} numberOfLines={2}>
                      {t("adafin.manhwa.chapter_number", {
                        number: record.number,
                      })}
                      {" · "}
                      {queueDetail(record)}
                    </Text>
                  </View>
                  {failed ? (
                    <IconButton
                      icon='refresh'
                      label={t("adafin.downloads.retry_download")}
                      onPress={() => retryDownload(record.bookId)}
                      color='white'
                    />
                  ) : null}
                  <IconButton
                    icon='close'
                    label={t("adafin.downloads.cancel_download")}
                    onPress={() => void removeDownload(record.bookId)}
                  />
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text
            style={[manhwaStyles.sectionTitle, { marginBottom: 0 }]}
            accessibilityRole='header'
          >
            {t("adafin.downloads.by_title")}
          </Text>
        </View>
        {bySeries.length === 0 ? (
          <Text style={styles.empty}>{t("adafin.downloads.empty")}</Text>
        ) : (
          bySeries.map((entry, index) => (
            <View key={entry.seriesId}>
              {index > 0 ? <View style={styles.separator} /> : null}
              <View style={styles.row}>
                <Pressable
                  style={styles.rowText}
                  onPress={() => router.push(manhwaSeriesHref(entry.seriesId))}
                  accessibilityRole='button'
                >
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {entry.title}
                  </Text>
                  <Text style={styles.rowDetail}>
                    {t("adafin.downloads.series_summary", {
                      count: entry.downloaded,
                      size: formatBytes(entry.sizeBytes),
                    })}
                  </Text>
                </Pressable>
                <IconButton
                  icon='trash-outline'
                  label={t("adafin.downloads.remove_title")}
                  onPress={() =>
                    confirm(
                      t("adafin.downloads.remove_title_confirm", {
                        title: entry.title,
                      }),
                      remove,
                      cancel,
                      () =>
                        void removeDownloads(
                          (record) => record.seriesId === entry.seriesId,
                        ),
                    )
                  }
                />
              </View>
            </View>
          ))
        )}
        {bySeries.length > 0 ? (
          <View style={{ marginTop: 12, paddingHorizontal: PADDING - 8 }}>
            <TextButton
              label={t("adafin.downloads.remove_read_all")}
              onPress={() =>
                confirm(
                  t("adafin.downloads.remove_read_confirm"),
                  remove,
                  cancel,
                  () =>
                    void removeDownloads(
                      (record) =>
                        Boolean(record.copy) &&
                        !record.job &&
                        isChapterRead(record, queuedProgress(record.bookId)),
                    ),
                )
              }
            />
            <Pressable
              onPress={() =>
                confirm(
                  t("adafin.downloads.remove_all_confirm"),
                  remove,
                  cancel,
                  () => void removeDownloads(() => true),
                )
              }
              accessibilityRole='button'
              style={styles.textButton}
            >
              <Text style={styles.destructive}>
                {t("adafin.downloads.remove_all")}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <ManhwaDownloadSettings />
    </ScrollView>
  );
};

/**
 * The chapter downloads' settings: cellular and delete after reading. Shown at
 * the end of this screen and on the account sheet's Downloads settings page.
 */
export const ManhwaDownloadSettings: React.FC = () => {
  const { t } = useTranslation();
  const settings = useAtomValue(downloadSettingsAtom);
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text
          style={[manhwaStyles.sectionTitle, { marginBottom: 0 }]}
          accessibilityRole='header'
        >
          {t("adafin.downloads.settings")}
        </Text>
      </View>
      <View style={styles.setting}>
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle}>
            {t("adafin.downloads.cellular_setting")}
          </Text>
          <Text style={styles.rowDetail}>
            {t("adafin.downloads.cellular_hint")}
          </Text>
        </View>
        <Switch
          value={settings.allowCellular}
          onValueChange={(value) =>
            setDownloadSettings({ allowCellular: value })
          }
          accessibilityLabel={t("adafin.downloads.cellular_setting")}
        />
      </View>
      <View style={styles.separator} />
      <View style={styles.setting}>
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle}>
            {t("adafin.downloads.delete_after_reading")}
          </Text>
          <Text style={styles.rowDetail}>
            {t("adafin.downloads.delete_after_reading_hint")}
          </Text>
        </View>
        <Switch
          value={settings.deleteAfterReading}
          onValueChange={(value) =>
            setDownloadSettings({ deleteAfterReading: value })
          }
          accessibilityLabel={t("adafin.downloads.delete_after_reading")}
        />
      </View>
    </View>
  );
};
