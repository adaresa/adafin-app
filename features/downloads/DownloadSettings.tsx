import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, View } from "react-native";
import { toast } from "sonner-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { BITRATES } from "@/constants/Playback";
import { StorageSummary } from "@/design/components/StorageSummary";
import { layout } from "@/design/space";
import {
  downloadSettingsAtom,
  setDownloadSettings,
} from "@/features/manhwa/downloads/downloads";
import { manhwaTabVisibleAtom } from "@/features/manhwa/session/state";
import { SettingValue } from "@/features/settings/SettingValue";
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
    <ListItem title={t("adafin.hub.quality")}>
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
        trigger={<SettingValue label={quality.key} />}
      />
    </ListItem>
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
      <ListGroup>
        <ListItem title={t("adafin.hub.cellular")}>
          <SettingSwitch
            accessibilityLabel={t("adafin.hub.cellular")}
            value={hub.settings.allowCellular}
            onValueChange={(value) => setHubSettings({ allowCellular: value })}
          />
        </ListItem>
        <QualityRow />
        <ListItem
          title={t("adafin.hub.smart")}
          subtitle={t("adafin.hub.smart_hint")}
        >
          <SettingSwitch
            accessibilityLabel={t("adafin.hub.smart")}
            value={hub.settings.smart}
            onValueChange={(value) => setHubSettings({ smart: value })}
          />
        </ListItem>
        {manhwa ? (
          <ListItem
            title={t("adafin.downloads.delete_after_reading")}
            subtitle={t("adafin.downloads.delete_after_reading_hint")}
          >
            <SettingSwitch
              accessibilityLabel={t("adafin.downloads.delete_after_reading")}
              value={chapterSettings.deleteAfterReading}
              onValueChange={(value) =>
                setDownloadSettings({ deleteAfterReading: value })
              }
            />
          </ListItem>
        ) : null}
      </ListGroup>
      {hub.titles.length > 0 ? (
        <ListGroup>
          <ListItem
            title={t("adafin.hub.remove_everything")}
            textColor='red'
            onPress={removeAll}
          />
        </ListGroup>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: layout.sectionGapAbove },
});
