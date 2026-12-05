import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { Alert, Platform, StyleSheet, Switch, View } from "react-native";
import { toast } from "sonner-native";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { RollingText } from "@/design/components/RollingText";
import { StorageSummary } from "@/design/components/StorageSummary";
import { TideText } from "@/design/components/TideText";
import { useTideHaptic } from "@/design/haptics";
import { hairline, layout, radii } from "@/design/space";
import {
  downloadSettingsAtom,
  setDownloadSettings,
} from "@/features/manhwa/downloads/downloads";
import { manhwaTabVisibleAtom } from "@/features/manhwa/session/state";
import { useDownloadsHub } from "./hub";
import { cellularLabel, storageText } from "./presentation";
import { setHubSettings } from "./settings";

function SettingRow({
  title,
  hint,
  switchLabel = title,
  value,
  onChange,
}: {
  title: string;
  hint?: string;
  /**
   * When the title says the state, a fixed name for the switch; the title
   * then rolls to its new words as the switch moves.
   */
  switchLabel?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  // iOS's switch ticks by itself; Android's is silent.
  const tick = useTideHaptic("select");
  const saysState = switchLabel !== title;
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        {saysState ? (
          <RollingText
            variant='rowTitle'
            text={title}
            // Up when it turns on, down when it turns off.
            direction={value ? 1 : -1}
          />
        ) : (
          <TideText variant='rowTitle'>{title}</TideText>
        )}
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
        accessibilityLabel={switchLabel}
      />
    </View>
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
          title={cellularLabel(t, hub.settings.allowCellular)}
          switchLabel={t("adafin.hub.cellular")}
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
