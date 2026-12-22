import { type FC, memo, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { tide, withAlpha } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { StateTransition } from "@/design/components/StateTransition";
import { TideIcon } from "@/design/components/TideIcon";
import { PRESS_SCALE_SMALL, popFrom } from "@/design/motion";
import { useSettings } from "@/utils/atoms/settings";
import { PLAYER_CHROME } from "./constants";
import { SeekButton } from "./SeekButton";

/** True once `active` has lasted a moment: a short wait draws nothing. */
export const useSlowWait = (active: boolean): boolean => {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(
      () => setSlow(true),
      PLAYER_CHROME.SPINNER_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [active]);
  return active && slow;
};

interface CenterControlsProps {
  isPlaying: boolean;
  isWaiting: boolean;
  togglePlay: () => void;
  handleSkipBackward: () => void;
  handleSkipForward: () => void;
  /** How far above the middle they stand. */
  lift: number;
}

const CenterControlsComponent: FC<CenterControlsProps> = ({
  isPlaying,
  isWaiting,
  togglePlay,
  handleSkipBackward,
  handleSkipForward,
  lift,
}) => {
  const { t } = useTranslation();
  const { settings } = useSettings();

  return (
    <View style={[styles.row, { bottom: lift * 2 }]} pointerEvents='box-none'>
      <SeekButton
        direction='back'
        seconds={settings.rewindSkipTime}
        accessibilityLabel={t("player.skip_back", {
          seconds: settings.rewindSkipTime,
        })}
        onPress={handleSkipBackward}
      />
      <PressableScale
        onPress={togglePlay}
        scale={PRESS_SCALE_SMALL}
        accessibilityRole='button'
        accessibilityLabel={t(isPlaying ? "player.pause" : "player.play")}
        accessibilityState={{ busy: isWaiting }}
        style={styles.play}
      >
        {isWaiting ? (
          <ActivityIndicator size='large' color={tide.text} />
        ) : (
          <StateTransition
            stateKey={isPlaying ? "pause" : "play"}
            popFrom={popFrom.glyph}
          >
            <TideIcon
              name={isPlaying ? "pause" : "play"}
              size={PLAY_GLYPH}
              color={tide.text}
            />
          </StateTransition>
        )}
      </PressableScale>
      <SeekButton
        direction='forward'
        seconds={settings.forwardSkipTime}
        accessibilityLabel={t("player.skip_forward", {
          seconds: settings.forwardSkipTime,
        })}
        onPress={handleSkipForward}
      />
    </View>
  );
};

export const CenterControls = memo(CenterControlsComponent);

const PLAY_GLYPH = 44;

const styles = StyleSheet.create({
  row: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 36,
  },
  play: {
    width: PLAYER_CHROME.PLAY_TARGET,
    height: PLAYER_CHROME.PLAY_TARGET,
    borderRadius: PLAYER_CHROME.PLAY_TARGET / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: withAlpha(tide.reader, PLAYER_CHROME.DISC_OPACITY),
  },
});
