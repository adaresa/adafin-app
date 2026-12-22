import type { FC } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet } from "react-native";
import { PLAYBACK_SPEEDS } from "@/components/PlaybackSpeedSelector";
import { Chip } from "@/design/components/Chip";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { PlaybackSpeedScope } from "../utils/playback-speed-settings";
import { OptionRow } from "./OptionRow";
import { usePanelEndPadding } from "./PlayerPanel";
import { usePlayerMenus } from "./usePlayerMenus";

/** Chips wide enough for the chosen speed to show without a scroll. */
const SPEED_CHIP_WIDTH = 68;

interface MorePanelProps {
  playbackSpeed: number;
  setPlaybackSpeed?: (speed: number, scope: PlaybackSpeedScope) => void;
  isZoomedToFill: boolean;
  onZoomToggle?: () => void;
  onPreviousItem?: () => void;
  previousIsEpisode: boolean;
  showTechnicalInfo: boolean;
  onToggleTechnicalInfo?: () => void;
  onOpenQuality: () => void;
}

/** What a viewer seldom needs, one tap further away. */
export const MorePanel: FC<MorePanelProps> = ({
  playbackSpeed,
  setPlaybackSpeed,
  isZoomedToFill,
  onZoomToggle,
  onPreviousItem,
  previousIsEpisode,
  showTechnicalInfo,
  onToggleTechnicalInfo,
  onOpenQuality,
}) => {
  const { t } = useTranslation();
  const end = usePanelEndPadding();
  const { quality } = usePlayerMenus();
  const speedIndex = PLAYBACK_SPEEDS.findIndex(
    (speed) => speed.value === playbackSpeed,
  );

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: end }}>
      {setPlaybackSpeed ? (
        <>
          <TideText
            variant='eyebrow'
            color='text3'
            accessibilityRole='header'
            style={styles.heading}
          >
            {t("player.menu.speed")}
          </TideText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.speeds}
            contentOffset={{
              x: Math.max(0, speedIndex - 2) * SPEED_CHIP_WIDTH,
              y: 0,
            }}
          >
            {PLAYBACK_SPEEDS.map((speed) => (
              <Chip
                key={speed.value}
                label={speed.label}
                selected={speed.value === playbackSpeed}
                onPress={() =>
                  setPlaybackSpeed(speed.value, PlaybackSpeedScope.All)
                }
              />
            ))}
          </ScrollView>
        </>
      ) : null}
      {quality.length > 0 ? (
        <OptionRow
          icon='settings'
          label={t("player.menu.quality")}
          value={quality.find((option) => option.selected)?.label}
          chevron
          onPress={onOpenQuality}
        />
      ) : null}
      {onPreviousItem ? (
        <OptionRow
          icon='previousItem'
          label={t(
            previousIsEpisode
              ? "player.previous_episode"
              : "player.previous_item",
          )}
          onPress={onPreviousItem}
        />
      ) : null}
      {onZoomToggle ? (
        <OptionRow
          icon={isZoomedToFill ? "zoomOut" : "zoomIn"}
          label={t("player.zoom_to_fill")}
          checked={isZoomedToFill}
          onPress={onZoomToggle}
        />
      ) : null}
      {onToggleTechnicalInfo ? (
        <OptionRow
          icon='info'
          label={t("player.menu.technical_info")}
          checked={showTechnicalInfo}
          onPress={onToggleTechnicalInfo}
        />
      ) : null}
    </ScrollView>
  );
};

export const QualityPanel: FC = () => {
  const end = usePanelEndPadding();
  const { quality } = usePlayerMenus();
  return (
    <ScrollView
      accessibilityRole='radiogroup'
      contentContainerStyle={{ paddingBottom: end }}
    >
      {quality.map(({ key, ...option }) => (
        <OptionRow key={key} {...option} />
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  heading: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 12,
    paddingBottom: 10,
  },
  speeds: {
    gap: layout.chipGap,
    paddingHorizontal: layout.screenMargin,
    paddingBottom: 14,
  },
});
