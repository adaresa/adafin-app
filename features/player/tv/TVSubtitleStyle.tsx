import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { TVSheetTiming } from "@/constants/TVSheet";
import { TVSettingsRangeStepper } from "@/features/settings/tv/TVSettingsRangeStepper";
import { useSettings } from "@/utils/atoms/settings";
import { requestTVFocus } from "@/utils/requestTVFocus";
import { scaleSize } from "@/utils/scaleSize";

/** In a side panel: how big, how high and how early the subtitles are, applied as it changes. */
export function TVSubtitleStyle({
  delay: openedAt = 0,
  onDelayChange,
}: {
  /** Seconds. */
  delay?: number;
  onDelayChange?: (seconds: number) => void;
}) {
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const [delay, setDelay] = useState(openedAt);
  const rows = useRef<ViewInstance>(null);

  useEffect(() => {
    const timer = setTimeout(
      () => requestTVFocus(rows.current),
      TVSheetTiming.focusDelayMs,
    );
    return () => clearTimeout(timer);
  }, []);

  return (
    <View ref={rows} collapsable={false} style={styles.rows}>
      <TVSettingsRangeStepper
        label={t("home.settings.subtitles.subtitle_size")}
        value={settings.subtitleSize}
        min={0.1}
        max={3}
        step={0.1}
        formatValue={(value) => `${value.toFixed(1)}x`}
        disabledByAdmin={pluginSettings?.subtitleSize?.locked}
        onChange={(value) =>
          updateSettings({ subtitleSize: Math.round(value * 10) / 10 })
        }
      />
      {onDelayChange ? (
        <TVSettingsRangeStepper
          label={t("player.subtitle_sync")}
          value={delay}
          min={-5}
          max={5}
          step={0.25}
          formatValue={(value) =>
            `${value > 0 ? "+" : ""}${Number(value.toFixed(2))} s`
          }
          onChange={(value) => {
            setDelay(value);
            onDelayChange(value);
          }}
        />
      ) : null}
      <TVSettingsRangeStepper
        label={t("home.settings.subtitles.subtitle_margin_y")}
        value={settings.subtitleMarginY ?? 0}
        min={-100}
        max={100}
        step={5}
        disabledByAdmin={pluginSettings?.subtitleMarginY?.locked}
        onChange={(value) => updateSettings({ subtitleMarginY: value })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { gap: scaleSize(8), paddingHorizontal: scaleSize(28) },
});
