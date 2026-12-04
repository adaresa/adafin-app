import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import { Text } from "@/components/common/Text";
import { useScaledTVTypography } from "@/constants/TVTypography";
import {
  TVAlignmentCard,
  TVStepperControl,
} from "@/features/player/SubtitleModalCards";
import { useSettings } from "@/utils/atoms/settings";
import { styles } from "./styles";
import type { TVSubtitleSheet } from "./useTVSubtitleSheet";

/** A control with its label on the right. */
function SettingRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const typography = useScaledTVTypography();
  return (
    <View style={styles.settingRow}>
      {children}
      <Text style={[styles.settingLabel, { fontSize: typography.callout }]}>
        {label}
      </Text>
    </View>
  );
}

/** Subtitle size, sync, margin and alignment, applied as they change. */
export function SubtitleSettingsTab({ sheet }: { sheet: TVSubtitleSheet }) {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();
  const { modalState, subtitleDelay, setSubtitleDelay } = sheet;

  return (
    <View style={styles.section}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.settingsScroll}
        contentContainerStyle={styles.settingsScrollContent}
      >
        <SettingRow label={t("home.settings.subtitles.subtitle_size")}>
          <TVStepperControl
            value={settings.subtitleSize}
            min={0.1}
            max={3.0}
            step={0.1}
            formatValue={(v) => `${v.toFixed(1)}x`}
            onChange={(newValue) => {
              updateSettings({
                subtitleSize: Math.round(newValue * 10) / 10,
              });
            }}
            hasTVPreferredFocus={true}
          />
        </SettingRow>

        {modalState?.onSubtitleDelayChange && (
          <SettingRow label={t("player.subtitle_sync")}>
            <TVStepperControl
              value={subtitleDelay}
              min={-5}
              max={5}
              step={0.25}
              formatValue={(value) =>
                `${value > 0 ? "+" : ""}${Number(value.toFixed(2))} s`
              }
              onChange={(value) => {
                setSubtitleDelay(value);
                modalState.onSubtitleDelayChange?.(value);
              }}
            />
          </SettingRow>
        )}

        <SettingRow label={t("home.settings.subtitles.subtitle_margin_y")}>
          <TVStepperControl
            value={settings.subtitleMarginY ?? 0}
            min={-100}
            max={100}
            step={5}
            formatValue={(v) => `${v}`}
            onChange={(newValue) => {
              updateSettings({ subtitleMarginY: newValue });
            }}
          />
        </SettingRow>

        <SettingRow label={t("home.settings.subtitles.subtitle_align_x")}>
          <View style={styles.alignmentRow}>
            {(["left", "center", "right"] as const).map((align) => (
              <TVAlignmentCard
                key={align}
                label={t(`home.settings.subtitles.align.${align}`) || align}
                selected={(settings.subtitleAlignX ?? "center") === align}
                onPress={() => updateSettings({ subtitleAlignX: align })}
              />
            ))}
          </View>
        </SettingRow>

        <SettingRow label={t("home.settings.subtitles.subtitle_align_y")}>
          <View style={styles.alignmentRow}>
            {(["top", "center", "bottom"] as const).map((align) => (
              <TVAlignmentCard
                key={align}
                label={t(`home.settings.subtitles.align.${align}`) || align}
                selected={(settings.subtitleAlignY ?? "bottom") === align}
                onPress={() => updateSettings({ subtitleAlignY: align })}
              />
            ))}
          </View>
        </SettingRow>
      </ScrollView>
    </View>
  );
}
