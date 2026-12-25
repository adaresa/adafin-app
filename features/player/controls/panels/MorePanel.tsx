import { useAtom, useAtomValue } from "jotai";
import { type ComponentRef, type FC, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { PLAYBACK_SPEEDS } from "@/components/PlaybackSpeedSelector";
import { SLEEP_TIMER_MINUTES } from "@/constants/Playback";
import { Chip } from "@/design/components/Chip";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import {
  sleepTimerAtom,
  sleepTimerMinutesLeft,
  startSleepTimer,
} from "@/utils/atoms/sleepTimer";
import { PlaybackSpeedScope } from "../utils/playback-speed-settings";
import { OptionRow } from "./OptionRow";
import { usePanelEndPadding } from "./PlayerPanel";
import { usePlayerMenus } from "./usePlayerMenus";

/** This many speeds show without a scroll, however narrow the panel. */
const SPEEDS_IN_VIEW = 4;

interface MorePanelProps {
  playbackSpeed: number;
  setPlaybackSpeed?: (speed: number, scope: PlaybackSpeedScope) => void;
  isZoomedToFill: boolean;
  onZoomToggle?: () => void;
  onPreviousItem?: () => void;
  showTechnicalInfo: boolean;
  onToggleTechnicalInfo?: () => void;
  onOpenQuality: () => void;
  onOpenSleepTimer?: () => void;
  onOpenGroup?: () => void;
  onLock: () => void;
}

/** What a viewer seldom needs, one tap further away. */
export const MorePanel: FC<MorePanelProps> = ({
  playbackSpeed,
  setPlaybackSpeed,
  isZoomedToFill,
  onZoomToggle,
  onPreviousItem,
  showTechnicalInfo,
  onToggleTechnicalInfo,
  onOpenQuality,
  onOpenSleepTimer,
  onOpenGroup,
  onLock,
}) => {
  const { t } = useTranslation();
  const end = usePanelEndPadding();
  const { quality } = usePlayerMenus();
  const sleepTimer = useAtomValue(sleepTimerAtom);
  const speedIndex = PLAYBACK_SPEEDS.findIndex(
    (speed) => speed.value === playbackSpeed,
  );

  const speeds = useRef<ComponentRef<typeof ScrollView>>(null);
  // Opens on the chosen speed, with half a chip ahead of it to say there is more.
  const firstSpeed =
    speedIndex < SPEEDS_IN_VIEW ? -1 : speedIndex - (SPEEDS_IN_VIEW - 2);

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
            ref={speeds}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.speeds}
          >
            {PLAYBACK_SPEEDS.map((speed, index) => (
              <View
                key={speed.value}
                onLayout={
                  index === firstSpeed
                    ? ({ nativeEvent: { layout: chip } }) =>
                        speeds.current?.scrollTo({
                          x: chip.x + chip.width / 2,
                          animated: false,
                        })
                    : undefined
                }
              >
                <Chip
                  label={speed.label}
                  selected={speed.value === playbackSpeed}
                  onPress={() =>
                    setPlaybackSpeed(speed.value, PlaybackSpeedScope.All)
                  }
                />
              </View>
            ))}
          </ScrollView>
        </>
      ) : null}
      {onOpenGroup ? (
        <OptionRow
          icon='switchAccount'
          label={t("syncplay.title")}
          chevron
          onPress={onOpenGroup}
        />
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
      {onOpenSleepTimer ? (
        <OptionRow
          icon='sleepTimer'
          label={t("player.sleep_timer")}
          value={
            sleepTimer
              ? t("player.sleep_timer_left", {
                  minutes: sleepTimerMinutesLeft(sleepTimer),
                })
              : undefined
          }
          chevron
          onPress={onOpenSleepTimer}
        />
      ) : null}
      {onPreviousItem ? (
        <OptionRow
          icon='previousItem'
          label={t("player.previous_item")}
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
      <OptionRow
        icon='lock'
        label={t("player.lock_controls")}
        onPress={onLock}
      />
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

export const SleepTimerPanel: FC<{ onDone: () => void }> = ({ onDone }) => {
  const { t } = useTranslation();
  const end = usePanelEndPadding();
  const [timer, setTimer] = useAtom(sleepTimerAtom);
  const choose = (minutes: number | null) => {
    setTimer(minutes === null ? null : startSleepTimer(minutes));
    onDone();
  };
  return (
    <ScrollView
      accessibilityRole='radiogroup'
      contentContainerStyle={{ paddingBottom: end }}
    >
      <OptionRow
        label={t("player.sleep_timer_none")}
        selected={timer === null}
        onPress={() => choose(null)}
      />
      {SLEEP_TIMER_MINUTES.map((minutes) => (
        <OptionRow
          key={minutes}
          label={t("player.sleep_timer_minutes", { minutes })}
          selected={timer?.minutes === minutes}
          onPress={() => choose(minutes)}
        />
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
