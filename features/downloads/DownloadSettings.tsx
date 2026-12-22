import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { Alert, Platform, StyleSheet, Switch, View } from "react-native";
import { toast } from "sonner-native";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { BITRATES } from "@/constants/Playback";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { StorageSummary } from "@/design/components/StorageSummary";
import { TideText } from "@/design/components/TideText";
import { useTideHaptic } from "@/design/haptics";
import { hairline, layout, radii } from "@/design/space";
import {
  downloadSettingsAtom,
  setDownloadSettings,
} from "@/features/manhwa/downloads/downloads";
import { manhwaTabVisibleAtom } from "@/features/manhwa/session/state";
import { useSettings } from "@/utils/atoms/settings";
import { AUTO_BITRATE } from "@/utils/bitrate";
import { useDownloadsHub } from "./hub";
import { storageText } from "./presentation";
import {
  defaultDownloadBitrate,
  downloadQualityAtom,
  setDownloadQuality,
} from "./quality";
import { setHubSettings } from "./settings";

function SettingRow({
  title,
  hint,
  value,
  onChange,
}: {
  title: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  // iOS's switch ticks by itself; Android's is silent.
  const tick = useTideHaptic("select");
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <TideText variant='rowTitle'>{title}</TideText>
        {hint ? (
          <TideText variant='caption' color='text2' style={styles.hint}>
            {hint}
          </TideText>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={(next) => {
          if (Platform.OS === "android") tick();
          onChange(next);
        }}
        trackColor={{ true: tide.accent, false: tide.switchOff }}
        thumbColor={tide.text}
        accessibilityLabel={title}
      />
    </View>
  );
}

/** What a tap on a video's download button makes; holding it asks. */
function QualityRow() {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const picked = useAtomValue(downloadQualityAtom);
  const quality = defaultDownloadBitrate(
    settings.defaultBitrate ?? AUTO_BITRATE,
    picked,
  );
  return (
    <PlatformDropdown
      title={t("adafin.hub.quality")}
      groups={[
        {
          options: BITRATES.map((bitrate) => ({
            type: "radio" as const,
            label: bitrate.key,
            value: bitrate.key,
            selected: bitrate.key === quality.key,
            onPress: () => setDownloadQuality(bitrate),
          })),
        },
      ]}
      trigger={
        <View style={styles.row}>
          <TideText variant='rowTitle' style={styles.rowText}>
            {t("adafin.hub.quality")}
          </TideText>
          <TideText variant='rowTitle' color='text2'>
            {quality.key}
          </TideText>
        </View>
      }
    />
  );
}

/** One set for both engines, except "Delete chapters after reading". */
export function DownloadSettings() {
  const { t } = useTranslation();
  const hub = useDownloadsHub();
  const manhwa = useAtomValue(manhwaTabVisibleAtom);
  const chapterSettings = useAtomValue(downloadSettingsAtom);
  const storage = storageText(t, hub.storage, manhwa);

  const removeAll = () =>
    Alert.alert(t("adafin.hub.remove_everything_confirm"), undefined, [
      { text: t("adafin.downloads.cancel"), style: "cancel" },
      {
        text: t("adafin.downloads.remove"),
        style: "destructive",
        onPress: () => {
          void (async () => {
            for (const title of hub.titles) await hub.remove(title);
            toast.success(
              t("adafin.hub.removed", { count: hub.titles.length }),
            );
          })();
        },
      },
    ]);

  return (
    <View style={styles.page}>
      <StorageSummary
        used={storage.used}
        lines={storage.lines}
        fraction={hub.storage.fraction}
        accessibilityLabel={storage.accessibilityLabel}
      />
      <View style={styles.group}>
        <SettingRow
          title={t("adafin.hub.cellular")}
          value={hub.settings.allowCellular}
          onChange={(value) => setHubSettings({ allowCellular: value })}
        />
        <View style={styles.separator} />
        <QualityRow />
        <View style={styles.separator} />
        <SettingRow
          title={t("adafin.hub.smart")}
          hint={t("adafin.hub.smart_hint")}
          value={hub.settings.smart}
          onChange={(value) => setHubSettings({ smart: value })}
        />
        {manhwa ? (
          <>
            <View style={styles.separator} />
            <SettingRow
              title={t("adafin.downloads.delete_after_reading")}
              hint={t("adafin.downloads.delete_after_reading_hint")}
              value={chapterSettings.deleteAfterReading}
              onChange={(value) =>
                setDownloadSettings({ deleteAfterReading: value })
              }
            />
          </>
        ) : null}
      </View>
      {hub.titles.length > 0 ? (
        <Button
          label={t("adafin.hub.remove_everything")}
          variant='secondary'
          onPress={removeAll}
          style={styles.remove}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingTop: 12, gap: 20 },
  group: {
    marginHorizontal: layout.screenMargin,
    borderRadius: radii.group,
    backgroundColor: tide.surface,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rowText: { flex: 1 },
  hint: { marginTop: 2 },
  separator: {
    height: hairline.width,
    backgroundColor: tide.line,
    marginLeft: 16,
  },
  remove: { marginHorizontal: layout.screenMargin, alignSelf: "flex-start" },
});
