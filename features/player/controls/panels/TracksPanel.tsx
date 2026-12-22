import type { FC } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { SUBTITLE_SIZE } from "@/constants/Playback";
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

const SubtitleSize: FC<{
  size: number;
  locked: boolean;
  onChange: (size: number) => void;
}> = ({ size, locked, onChange }) => {
  const { t } = useTranslation();
  const change = (by: number) => {
    if (!locked) onChange(size + by);
  };
  const text = `${size.toFixed(1)}×`;
  return (
    <View
      style={[styles.size, locked && styles.locked]}
      accessible
      accessibilityRole='adjustable'
      accessibilityLabel={t("player.menu.subtitle_size")}
      accessibilityState={{ disabled: locked }}
      accessibilityValue={{ text }}
      accessibilityActions={[{ name: "decrement" }, { name: "increment" }]}
      onAccessibilityAction={({ nativeEvent }) =>
        change(
          nativeEvent.actionName === "increment"
            ? SUBTITLE_SIZE.step
            : -SUBTITLE_SIZE.step,
        )
      }
    >
      <TideText variant='bodySmall' style={styles.sizeLabel}>
        {t("player.menu.subtitle_size")}
      </TideText>
      <PlayerIconButton
        icon='remove'
        size={18}
        accessibilityLabel={t("player.smaller_subtitles")}
        onPress={() => change(-SUBTITLE_SIZE.step)}
        disabled={locked || size <= SUBTITLE_SIZE.min}
      />
      <TideText variant='rowTitle' tabular style={styles.sizeValue}>
        {text}
      </TideText>
      <PlayerIconButton
        icon='add'
        size={18}
        accessibilityLabel={t("player.larger_subtitles")}
        onPress={() => change(SUBTITLE_SIZE.step)}
        disabled={locked || size >= SUBTITLE_SIZE.max}
      />
    </View>
  );
};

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
      <SubtitleSize
        size={menus.subtitleSize}
        locked={menus.subtitleSizeLocked}
        onChange={menus.setSubtitleSize}
      />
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
  size: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
    paddingLeft: layout.screenMargin,
    paddingRight: 8,
    borderTopWidth: hairline.width,
    borderTopColor: tide.line,
  },
  sizeLabel: { flex: 1 },
  sizeValue: { minWidth: 40, textAlign: "center" },
  locked: { opacity: 0.4 },
});
