import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, Switch, View } from "react-native";
import { toast } from "sonner-native";
import { tide } from "@/adafin/design/colors";
import { Button } from "@/adafin/design/components/Button";
import { StorageSummary } from "@/adafin/design/components/StorageSummary";
import { TideText } from "@/adafin/design/components/TideText";
import { hairline, layout, radii } from "@/adafin/design/space";
import {
  downloadSettingsAtom,
  setDownloadSettings,
} from "@/adafin/manhwa/downloads/downloads";
import { manhwaTabVisibleAtom } from "@/adafin/manhwa/session/state";
import { useDownloadsHub } from "./hub";
import { storageText } from "./presentation";
import { setHubSettings } from "./settings";

function SettingRow({
  title,
  hint,
  value,
  onChange,
}: {
  title: string;
  hint: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <TideText variant='rowTitle'>{title}</TideText>
        <TideText variant='caption' color='text2' style={styles.hint}>
          {hint}
        </TideText>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: tide.accent, false: tide.switchOff }}
        thumbColor={tide.text}
        accessibilityLabel={title}
      />
    </View>
  );
}

/**
 * The account sheet's Downloads settings (M12): one set for episodes, films
 * and chapters. The cellular rule and smart downloads hold for both engines;
 * "Delete chapters after reading" stays the chapters' own.
 */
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
          hint={t("adafin.hub.cellular_hint")}
          value={hub.settings.allowCellular}
          onChange={(value) => setHubSettings({ allowCellular: value })}
        />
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
