import type { FC } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { SUBTITLE_SIZE, SUBTITLE_TIMING } from "@/constants/Playback";
import { tide } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { hairline, layout } from "@/design/space";
import { PlayerIconButton } from "../PlayerIconButton";
import { OptionRow } from "./OptionRow";
import { usePanelEndPadding } from "./PlayerPanel";
import { type MenuOption, usePlayerMenus } from "./usePlayerMenus";

const Tracks: FC<{ title: string; options: MenuOption[] }> = ({
  title,
  options,
}) => (
  <View accessibilityRole='radiogroup' accessibilityLabel={title}>
    <TideText
      variant='eyebrow'
      color='text3'
      accessibilityRole='header'
      style={styles.heading}
    >
      {title}
    </TideText>
    {options.map(({ key, ...option }) => (
      <OptionRow key={key} {...option} />
    ))}
  </View>
);

interface StepperProps {
  label: string;
  /** What stands between the buttons. */
  text: string;
  lessLabel: string;
  moreLabel: string;
  value: number;
  range: { min: number; max: number; step: number };
  locked?: boolean;
  onChange: (value: number) => void;
}

/** One value with a button on either side. */
const Stepper: FC<StepperProps> = ({
  label,
  text,
  lessLabel,
  moreLabel,
  value,
  range,
  locked = false,
  onChange,
}) => {
  const change = (by: number) => {
    if (!locked) onChange(value + by);
  };
  return (
    <View
      style={[styles.stepper, locked && styles.locked]}
      accessible
      accessibilityRole='adjustable'
      accessibilityLabel={label}
      accessibilityState={{ disabled: locked }}
      accessibilityValue={{ text }}
      accessibilityActions={[{ name: "decrement" }, { name: "increment" }]}
      onAccessibilityAction={({ nativeEvent }) =>
        change(
          nativeEvent.actionName === "increment" ? range.step : -range.step,
        )
      }
    >
      <TideText variant='bodySmall' style={styles.stepperLabel}>
        {label}
      </TideText>
      <PlayerIconButton
        icon='remove'
        size={18}
        accessibilityLabel={lessLabel}
        onPress={() => change(-range.step)}
        disabled={locked || value <= range.min}
      />
      <TideText variant='rowTitle' tabular style={styles.stepperValue}>
        {text}
      </TideText>
      <PlayerIconButton
        icon='add'
        size={18}
        accessibilityLabel={moreLabel}
        onPress={() => change(range.step)}
        disabled={locked || value >= range.max}
      />
    </View>
  );
};

/** "+0.5", "−1.25", "0". */
const signed = (seconds: number): string =>
  seconds === 0 ? "0" : `${seconds > 0 ? "+" : "−"}${Math.abs(seconds)}`;

/** Audio beside subtitles where there is room, under them where there is not. */
export const TracksPanel: FC<{ columns: boolean }> = ({ columns }) => {
  const { t } = useTranslation();
  const end = usePanelEndPadding();
  const menus = usePlayerMenus();

  const audio =
    menus.audio.length > 0 ? (
      <Tracks title={t("player.menu.audio")} options={menus.audio} />
    ) : null;
  const subtitles = (
    <>
      {menus.subtitles.length > 0 ? (
        <Tracks title={t("player.menu.subtitles")} options={menus.subtitles} />
      ) : null}
      <View style={styles.steppers}>
        <Stepper
          label={t("player.menu.subtitle_size")}
          text={`${menus.subtitleSize.toFixed(1)}×`}
          lessLabel={t("player.smaller_subtitles")}
          moreLabel={t("player.larger_subtitles")}
          value={menus.subtitleSize}
          range={SUBTITLE_SIZE}
          locked={menus.subtitleSizeLocked}
          onChange={menus.setSubtitleSize}
        />
        {menus.setSubtitleTiming ? (
          <Stepper
            label={t("player.subtitle_sync")}
            text={t("player.subtitle_timing_seconds", {
              seconds: signed(menus.subtitleTiming),
            })}
            lessLabel={t("player.subtitles_earlier")}
            moreLabel={t("player.subtitles_later")}
            value={menus.subtitleTiming}
            range={SUBTITLE_TIMING}
            onChange={menus.setSubtitleTiming}
          />
        ) : null}
        {menus.setAudioTiming ? (
          <Stepper
            label={t("player.audio_sync")}
            text={t("player.subtitle_timing_seconds", {
              seconds: signed(menus.audioTiming),
            })}
            lessLabel={t("player.audio_earlier")}
            moreLabel={t("player.audio_later")}
            value={menus.audioTiming}
            range={SUBTITLE_TIMING}
            onChange={menus.setAudioTiming}
          />
        ) : null}
      </View>
    </>
  );

  if (columns && audio) {
    return (
      <View style={styles.columns}>
        <ScrollView
          style={styles.column}
          contentContainerStyle={{ paddingBottom: end }}
        >
          {audio}
        </ScrollView>
        <ScrollView
          style={[styles.column, styles.second]}
          contentContainerStyle={{ paddingBottom: end }}
        >
          {subtitles}
        </ScrollView>
      </View>
    );
  }
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: end }}>
      {audio}
      {subtitles}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  columns: { flex: 1, flexDirection: "row" },
  column: { flex: 1 },
  second: { borderLeftWidth: hairline.width, borderLeftColor: tide.line },
  heading: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 12,
    paddingBottom: 6,
  },
  steppers: {
    marginTop: 8,
    borderTopWidth: hairline.width,
    borderTopColor: tide.line,
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: layout.screenMargin,
    paddingRight: 8,
  },
  stepperLabel: { flex: 1 },
  // Wide enough for "−1.25 s", so the buttons of both rows stand in line.
  stepperValue: { minWidth: 64, textAlign: "center" },
  locked: { opacity: 0.4 },
});
