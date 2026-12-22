import { ExpoAvRoutePickerView } from "@douglowder/expo-av-route-picker-view";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { MUSIC_SEEK_STEP } from "@/constants/Music";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { StateTransition } from "@/design/components/StateTransition";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL, popFrom } from "@/design/motion";
import { radii, sizes } from "@/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";
import { useNowPlayingVolume } from "@/hooks/useNowPlayingVolume";
import { CastButton } from "@/modules/mpv-player/src/cast";
import { isSystemVolumeAvailable } from "@/modules/system-volume";
import {
  type RepeatMode,
  useMusicPlayer,
} from "@/providers/MusicPlayerProvider";
import { formatDuration } from "@/utils/time";
import { MusicSlider } from "./MusicSlider";

const PLAY_SIZE = 70;
const TICKS_PER_SECOND = 10_000_000;
/** From here on Previous starts the song over instead of going back one. */
const RESTART_AFTER_SECONDS = 3;
const REPEAT_ORDER: readonly RepeatMode[] = ["off", "all", "one"];
const AIRPLAY_SIZE = 44;

const clock = (seconds: number) => formatDuration(seconds * TICKS_PER_SECOND);

/** Where the song is, with the time gone and the time left. */
export function SongProgress() {
  const { t } = useTranslation();
  const { progress, duration, seek } = useMusicPlayer();
  const position = useSharedValue(progress);
  const start = useSharedValue(0);
  const end = useSharedValue(duration > 0 ? duration : 1);
  // Under a finger the line and the times follow it, not the song.
  const [scrub, setScrub] = useState<number>();

  useEffect(() => {
    if (scrub === undefined) position.value = progress;
  }, [progress, scrub, position]);
  useEffect(() => {
    end.value = duration > 0 ? duration : 1;
  }, [duration, end]);

  const at = scrub ?? progress;
  return (
    <View>
      <MusicSlider
        value={position}
        minimum={start}
        maximum={end}
        onScrub={setScrub}
        onChange={seek}
        accessibilityLabel={t("music.position")}
        accessibilityText={t("music.position_value", {
          position: clock(progress),
          duration: clock(duration),
        })}
        onStep={(direction) =>
          seek(
            Math.min(
              duration,
              Math.max(0, progress + direction * MUSIC_SEEK_STEP),
            ),
          )
        }
      />
      <View
        style={styles.times}
        accessibilityElementsHidden
        importantForAccessibility='no-hide-descendants'
      >
        <Time text={clock(at)} />
        <Time text={`-${clock(Math.max(0, duration - at))}`} />
      </View>
    </View>
  );
}

function Time({ text }: { text: string }) {
  return (
    <TideText
      variant='caption'
      color='text2'
      tabular
      maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
    >
      {text}
    </TideText>
  );
}

/** Shuffle, previous, play, next and repeat. */
export function Transport() {
  const { t } = useTranslation();
  const {
    queue,
    queueIndex,
    isPlaying,
    isLoading,
    progress,
    repeatMode,
    shuffleEnabled,
    canEditQueue,
    togglePlayPause,
    next,
    previous,
    setRepeatMode,
    toggleShuffle,
  } = useMusicPlayer();
  const canGoNext = queueIndex < queue.length - 1 || repeatMode === "all";
  const canGoPrevious =
    queueIndex > 0 || progress > RESTART_AFTER_SECONDS || repeatMode === "all";

  return (
    <View style={styles.transport}>
      <Mode
        icon='shuffle'
        on={shuffleEnabled}
        // A Cast receiver cannot shuffle the queue it plays.
        disabled={!canEditQueue}
        onPress={toggleShuffle}
        accessibilityLabel={t("music.shuffle")}
      />
      <Skip
        icon='skipPrevious'
        disabled={!canGoPrevious || isLoading}
        onPress={previous}
        accessibilityLabel={t("music.previous")}
      />
      <PressableScale
        onPress={togglePlayPause}
        disabled={isLoading}
        haptic='start'
        accessibilityRole='button'
        accessibilityLabel={isPlaying ? t("music.pause") : t("music.play")}
        accessibilityState={{ disabled: isLoading, busy: isLoading }}
        style={styles.play}
      >
        {isLoading ? (
          <ActivityIndicator color={tide.onAccent} />
        ) : (
          <StateTransition
            stateKey={isPlaying ? "pause" : "play"}
            popFrom={popFrom.glyph}
          >
            <TideIcon
              name={isPlaying ? "pause" : "play"}
              size={32}
              color={tide.onAccent}
            />
          </StateTransition>
        )}
      </PressableScale>
      <Skip
        icon='skipNext'
        disabled={!canGoNext || isLoading}
        onPress={next}
        accessibilityLabel={t("music.next")}
      />
      <Mode
        icon={repeatMode === "one" ? "repeatOne" : "repeat"}
        on={repeatMode !== "off"}
        onPress={() =>
          setRepeatMode(
            REPEAT_ORDER[
              (REPEAT_ORDER.indexOf(repeatMode) + 1) % REPEAT_ORDER.length
            ],
          )
        }
        accessibilityLabel={t(`music.repeat.${repeatMode}`)}
      />
    </View>
  );
}

function Skip({
  icon,
  disabled,
  onPress,
  accessibilityLabel,
}: {
  icon: TideIconName;
  disabled: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      scale={PRESS_SCALE_SMALL}
      haptic='select'
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      style={styles.skip}
    >
      <TideIcon
        name={icon}
        size={30}
        color={disabled ? tide.text3 : tide.text}
      />
    </PressableScale>
  );
}

/** Shuffle or repeat: on, it is bright with a dot under it, so it doesn't lean on colour alone. */
function Mode({
  icon,
  on,
  disabled = false,
  onPress,
  accessibilityLabel,
}: {
  icon: TideIconName;
  on: boolean;
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      scale={PRESS_SCALE_SMALL}
      haptic='toggle'
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: on, disabled }}
      style={[styles.mode, disabled && styles.disabled]}
    >
      <TideIcon name={icon} size={21} color={on ? tide.text : tide.text2} />
      <View style={[styles.dot, on && styles.dotOn]} />
    </PressableScale>
  );
}

/** The device's volume, where the app may set it. */
export function Volume({ isCastConnected }: { isCastConnected: boolean }) {
  const { t } = useTranslation();
  const { volume, setVolume } = useNowPlayingVolume(isCastConnected);
  const lowest = useSharedValue(0);
  const highest = useSharedValue(1);
  if (Platform.isTV || !isSystemVolumeAvailable()) return null;
  return (
    <View style={styles.volume}>
      <TideIcon name='volumeLow' size={15} color={tide.text2} />
      <View style={styles.volumeLine}>
        <MusicSlider
          value={volume}
          minimum={lowest}
          maximum={highest}
          onChange={setVolume}
          thumb={false}
          accessibilityLabel={t("music.volume")}
        />
      </View>
      <TideIcon name='volumeHigh' size={17} color={tide.text2} />
    </View>
  );
}

/** Where it plays (AirPlay, Cast) and the way to the queue. */
export function NowPlayingFooter({
  isCastConnected,
  queueOpen,
  onToggleQueue,
}: {
  isCastConnected: boolean;
  queueOpen: boolean;
  onToggleQueue: () => void;
}) {
  const { t } = useTranslation();
  const { queue } = useMusicPlayer();
  return (
    <View style={styles.footer}>
      <View style={styles.outputs}>
        {Platform.OS === "ios" && !Platform.isTV ? (
          <View style={styles.output}>
            <ExpoAvRoutePickerView
              style={styles.airplay}
              tintColor={tide.text2}
              activeTintColor={tide.accentText}
            />
          </View>
        ) : null}
        {Platform.isTV ? null : (
          <CastButton
            tintColor={isCastConnected ? tide.accentText : tide.text2}
            style={styles.cast}
          />
        )}
      </View>
      <PressableScale
        onPress={onToggleQueue}
        accessibilityRole='button'
        accessibilityLabel={t("music.queue_with_count", {
          count: queue.length,
        })}
        accessibilityState={{ expanded: queueOpen }}
        style={[styles.queue, queueOpen && styles.queueOpen]}
      >
        <TideIcon name='queue' size={17} color={tide.text} />
        <TideText
          variant='buttonSmall'
          maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
        >
          {t("music.queue")}
        </TideText>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  times: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: -10,
  },
  transport: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
    // The outer glyphs line up with the ends of the line above.
    marginHorizontal: -11,
  },
  play: {
    width: PLAY_SIZE,
    height: PLAY_SIZE,
    borderRadius: PLAY_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.accent,
  },
  skip: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
  },
  mode: {
    width: sizes.minTarget,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: { opacity: 0.35 },
  dot: {
    position: "absolute",
    bottom: 4,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  dotOn: { backgroundColor: tide.text },
  volume: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 6,
  },
  volumeLine: { flex: 1 },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 48,
    marginTop: 4,
  },
  outputs: { flexDirection: "row", alignItems: "center", gap: 12 },
  output: {
    width: AIRPLAY_SIZE,
    height: AIRPLAY_SIZE,
    marginLeft: -11,
    alignItems: "center",
    justifyContent: "center",
  },
  airplay: { width: AIRPLAY_SIZE, height: AIRPLAY_SIZE },
  cast: { width: 24, height: 24 },
  queue: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: sizes.minTarget,
    paddingHorizontal: 16,
    borderRadius: radii.capsule,
    backgroundColor: tide.surface2,
  },
  queueOpen: { backgroundColor: tide.surface3 },
});
