import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { tide } from "@/design/colors";
import { ProgressBar } from "@/design/components/ProgressBar";
import { TideText } from "@/design/components/TideText";
import { space } from "@/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";
import { MusicSlider } from "@/features/music/MusicSlider";
import { PLAYER_CHROME } from "@/features/player/controls/constants";
import SkipButton from "@/features/player/controls/SkipButton";
import { useSettings } from "@/utils/atoms/settings";
import { formatDuration } from "@/utils/time";
import type { Remote } from "./useRemote";
import type { RemoteSkip } from "./useRemoteSkip";

/** Where the video is: a line to drag, or only to look at when the device cannot seek. */
export function RemoteTimeline({
  remote,
  skip,
}: {
  remote: Remote;
  skip: RemoteSkip;
}) {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const { positionTicks, durationTicks } = remote.playback;
  // Under a finger the line and the times follow it, not the video.
  const [held, setHeld] = useState<number | null>(null);
  const position = useSharedValue(positionTicks);
  const start = useSharedValue(0);
  const end = useSharedValue(durationTicks || 1);

  useEffect(() => {
    position.value = held ?? positionTicks;
  }, [held, positionTicks, position]);
  useEffect(() => {
    end.value = durationTicks || 1;
  }, [durationTicks, end]);

  // Live television has no end to show.
  if (!durationTicks) return null;
  const at = held ?? positionTicks;
  const spoken = t("player.position_of", {
    position: formatDuration(positionTicks),
    duration: formatDuration(durationTicks),
  });
  return (
    <View style={styles.box}>
      {remote.can.skip ? (
        <MusicSlider
          value={position}
          minimum={start}
          maximum={end}
          color={tide.accent}
          onScrub={setHeld}
          onChange={(ticks) => {
            setHeld(null);
            remote.seekTo(ticks);
          }}
          accessibilityLabel={t("player.position")}
          accessibilityText={spoken}
          onStep={(direction) =>
            remote.skip(
              direction > 0
                ? settings.forwardSkipTime
                : -settings.rewindSkipTime,
            )
          }
        />
      ) : (
        <ProgressBar
          fraction={at / durationTicks}
          accessibilityLabel={t("player.position")}
          style={styles.still}
        />
      )}
      {/* Tall enough for the button all along: nothing under it may move as it comes. */}
      <View style={[styles.under, skip.expected && styles.withSkip]}>
        <View
          style={styles.times}
          accessibilityElementsHidden
          importantForAccessibility='no-hide-descendants'
        >
          <Time text={formatDuration(at)} />
          <Time text={`-${formatDuration(Math.max(0, durationTicks - at))}`} />
        </View>
        {skip.offer ? (
          <View style={styles.skip} pointerEvents='box-none'>
            <SkipButton
              showButton
              buttonText={skip.offer.label}
              onPress={skip.offer.onPress}
            />
          </View>
        ) : null}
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

const styles = StyleSheet.create({
  box: { paddingHorizontal: space.xs },
  still: { marginVertical: 20 },
  under: { marginTop: -10 },
  withSkip: { minHeight: PLAYER_CHROME.TARGET + space.s },
  times: { flexDirection: "row", justifyContent: "space-between" },
  skip: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    alignItems: "center",
  },
});
