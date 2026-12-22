import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtom } from "jotai";
import type React from "react";
import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { NEXT_EPISODE_COUNTDOWN_MS } from "@/constants/Playback";
import { tide, withAlpha } from "@/design/colors";
import { CardImage } from "@/design/components/CardImage";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { hairline, radii, sizes } from "@/design/space";
import { apiAtom } from "@/providers/JellyfinProvider";
import { episodePosition } from "@/utils/media/format";
import { fromJellyfin } from "@/utils/media/fromJellyfin";
import { PlayerIconButton } from "./PlayerIconButton";

interface NextEpisodeCountDownButtonProps {
  onFinish?: () => void;
  onPress?: () => void;
  /** Stays with this episode: the card goes and nothing plays by itself. */
  onDecline?: () => void;
  show: boolean;
  // False: a plain tap target that never advances, for an unreliable trigger
  // (credits metadata).
  autoAdvance?: boolean;
  remainingMs: number;
  isPlaying: boolean;
  itemId?: string | null;
  /** Not always an episode: a play queue can line up a movie. */
  nextItem?: BaseItemDto | null;
}

const COUNTDOWN_WINDOW_MS = NEXT_EPISODE_COUNTDOWN_MS;
// Positions come about once a second: the last sample can sit that far short of the end.
const END_OF_ITEM_MS = 1000;
const SAMPLE_MS = 1000;

const NextEpisodeCountDownButton: React.FC<NextEpisodeCountDownButtonProps> = ({
  onFinish,
  onPress,
  onDecline,
  show,
  autoAdvance = true,
  remainingMs,
  isPlaying,
  itemId,
  nextItem,
}) => {
  const progress = useSharedValue(0);
  const hasAdvancedRef = useRef(false);
  // Until a sample of this item that is clearly not the end, the remaining
  // time is the previous episode's and would chain through a whole season.
  const hasSeenItemRunningRef = useRef(false);
  const countedItemRef = useRef(itemId);

  // From the media clock, not a timer: it already follows speed, pauses and seeks.
  const target =
    show && autoAdvance
      ? Math.min(Math.max(1 - remainingMs / COUNTDOWN_WINDOW_MS, 0), 1)
      : 0;

  useEffect(() => {
    if (!show) {
      cancelAnimation(progress);
      progress.value = 0;
      hasAdvancedRef.current = false;
      return;
    }

    // Freeze the fill: the tween in flight would creep on for up to a sample.
    if (!isPlaying) {
      cancelAnimation(progress);
      return;
    }

    progress.value = withTiming(target, {
      duration: SAMPLE_MS,
      easing: Easing.linear,
    });

    return () => {
      cancelAnimation(progress);
    };
  }, [show, target, progress, isPlaying]);

  useEffect(() => {
    if (countedItemRef.current !== itemId) {
      countedItemRef.current = itemId;
      // An in-place switch keeps this mounted with `show` still true.
      cancelAnimation(progress);
      progress.value = 0;
      hasSeenItemRunningRef.current = false;
      hasAdvancedRef.current = false;
    }
    if (remainingMs > END_OF_ITEM_MS) hasSeenItemRunningRef.current = true;

    if (!show || !autoAdvance || !onFinish) return;
    if (hasAdvancedRef.current || !hasSeenItemRunningRef.current) return;
    // Android pauses at the end of a file instead of reporting past it.
    const reachedEnd = remainingMs <= 0;
    const stoppedAtEnd = !isPlaying && remainingMs <= END_OF_ITEM_MS;
    if (!reachedEnd && !stoppedAtEnd) return;
    hasAdvancedRef.current = true;
    onFinish();
  }, [show, autoAdvance, remainingMs, isPlaying, itemId, onFinish, progress]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${progress.value * 100}%`,
  }));

  const [api] = useAtom(apiAtom);
  const { t } = useTranslation();
  const card = useMemo(
    () =>
      nextItem ? fromJellyfin(nextItem, { api, t, wideWidth: 124 }) : undefined,
    [nextItem, api, t],
  );

  if (!show) {
    return null;
  }

  const isEpisode = nextItem?.Type === "Episode";
  const heading = t(isEpisode ? "player.next_episode" : "player.up_next");
  const title = [
    isEpisode
      ? episodePosition(t, nextItem?.ParentIndexNumber, nextItem?.IndexNumber)
      : undefined,
    nextItem?.Name,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={styles.card}>
      <PressableScale
        onPress={onPress}
        accessibilityRole='button'
        accessibilityLabel={[heading, title].filter(Boolean).join(", ")}
        style={styles.next}
      >
        {card ? (
          <View style={styles.thumb}>
            <CardImage image={card.wide} radius={radii.imageSmall}>
              <View style={styles.play}>
                <TideIcon name='play' size={22} color={tide.text} />
              </View>
            </CardImage>
          </View>
        ) : null}
        <View style={styles.text}>
          <TideText
            variant='eyebrow'
            color='textBody'
            numberOfLines={1}
            maxFontSizeMultiplier={1.4}
          >
            {heading}
          </TideText>
          <TideText
            variant='rowTitle'
            numberOfLines={2}
            maxFontSizeMultiplier={1.4}
            style={styles.title}
          >
            {title}
          </TideText>
          {/* Under the words, not behind them: a label over a moving fill is
            read on two colors at once. */}
          <View style={styles.track}>
            <Animated.View style={[styles.fill, fillStyle]} />
          </View>
        </View>
      </PressableScale>
      {onDecline ? (
        <PlayerIconButton
          icon='close'
          size={18}
          accessibilityLabel={t("player.keep_watching")}
          onPress={onDecline}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    width: 336,
    paddingRight: 2,
    borderRadius: radii.group,
    borderWidth: hairline.width,
    borderColor: tide.outline,
    backgroundColor: withAlpha(tide.sheet, 0.92),
  },
  next: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    paddingRight: 0,
  },
  thumb: { width: 108 },
  play: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: withAlpha(tide.reader, 0.3),
  },
  text: { flex: 1, minWidth: 0 },
  title: { marginTop: 4 },
  track: {
    height: sizes.progressHeight,
    marginTop: 8,
    borderRadius: sizes.progressHeight / 2,
    overflow: "hidden",
    backgroundColor: tide.track,
  },
  fill: { height: "100%", backgroundColor: tide.accent },
});

export default NextEpisodeCountDownButton;
