import type { ChapterInfo } from "@jellyfin/sdk/lib/generated-client";
import { type FC, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import Animated, {
  type AnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { useTideHaptic } from "@/design/haptics";
import { layout } from "@/design/space";
import { useControlsSafeAreaInsets } from "@/hooks/useControlsSafeAreaInsets";
import {
  chapterMarkers,
  chapterNameAt,
  formatChapterTime,
} from "@/utils/chapters";
import { PLAYER_CHROME } from "./constants";
import { type PlayerAction, PlayerActions } from "./PlayerActions";
import { PlayerIconButton } from "./PlayerIconButton";
import { Scrubber } from "./Scrubber";
import {
  ScrubPreview,
  type TrickplaySheet,
  type TrickplayTile,
} from "./ScrubPreview";

interface BottomControlsProps {
  chapters?: ChapterInfo[] | null;
  durationMs: number;
  isSliding: boolean;
  scrubMs: number;
  currentTime: number;
  remainingTime: number;
  /** False before the first tick, when the times mean nothing yet. */
  clockStarted: boolean;
  wide: boolean;
  actions: PlayerAction[];

  max: SharedValue<number>;
  progress: SharedValue<number>;
  cacheProgress: SharedValue<number>;
  handleSliderStart: () => void;
  handleSliderComplete: (value: number) => void;
  handleSliderCancel: () => void;
  handleSliderChange: (value: number) => void;
  seekTo: (value: number) => void;

  hasPreviousChapter: boolean;
  hasNextChapter: boolean;
  goToPreviousChapter: () => void;
  goToNextChapter: () => void;
  onOpenChapters: () => void;

  trickPlayUrl: TrickplayTile | null;
  trickplayInfo: TrickplaySheet | null;

  /** Everything but the scrubber steps aside while scrubbing. */
  asideStyle: AnimatedStyle<object>;
}

const finishTime = (remainingMs: number): string =>
  new Date(Date.now() + remainingMs).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

export const BottomControls: FC<BottomControlsProps> = ({
  chapters,
  durationMs,
  isSliding,
  scrubMs,
  currentTime,
  remainingTime,
  clockStarted,
  wide,
  actions,
  max,
  progress,
  cacheProgress,
  handleSliderStart,
  handleSliderComplete,
  handleSliderCancel,
  handleSliderChange,
  seekTo,
  hasPreviousChapter,
  hasNextChapter,
  goToPreviousChapter,
  goToNextChapter,
  onOpenChapters,
  trickPlayUrl,
  trickplayInfo,
  asideStyle,
}) => {
  const { t } = useTranslation();
  const insets = useControlsSafeAreaInsets();
  const tick = useTideHaptic("select");

  const markers = useMemo(
    () => chapterMarkers(chapters, durationMs),
    [chapters, durationMs],
  );
  const hasChapters = markers.length > 1;
  const shownMs = isSliding ? scrubMs : currentTime;
  const chapterName = useMemo(
    () => (hasChapters ? chapterNameAt(shownMs, chapters) : null),
    [hasChapters, shownMs, chapters],
  );
  const leftMs = isSliding ? durationMs - scrubMs : remainingTime;

  // One identity: a new handler rebuilds the scrubber's gesture.
  const startScrub = useCallback(() => {
    tick();
    handleSliderStart();
  }, [tick, handleSliderStart]);

  // Kept in the layout, so nothing moves when they appear.
  const timeStyle = [styles.time, !clockStarted && styles.unknown];

  const elapsed = (
    <TideText
      variant='secondary'
      tabular
      maxFontSizeMultiplier={1.3}
      style={timeStyle}
    >
      {formatChapterTime(shownMs)}
    </TideText>
  );
  // A stream of unknown length has nothing to scrub along.
  const seekable = durationMs > 0;
  const remaining = !seekable ? null : (
    <TideText
      variant='secondary'
      tabular
      maxFontSizeMultiplier={1.3}
      style={timeStyle}
    >
      -{formatChapterTime(leftMs)}
    </TideText>
  );
  const scrubber = !seekable ? null : (
    <Scrubber
      progress={progress}
      cacheProgress={cacheProgress}
      max={max}
      markers={markers}
      positionMs={currentTime}
      durationMs={durationMs}
      onStart={startScrub}
      onChange={handleSliderChange}
      onComplete={handleSliderComplete}
      onCancel={handleSliderCancel}
      onStep={seekTo}
      preview={
        isSliding ? (
          <ScrubPreview
            positionMs={scrubMs}
            chapterName={chapterName}
            tile={trickPlayUrl}
            sheet={trickplayInfo}
          />
        ) : null
      }
    />
  );

  return (
    <View
      pointerEvents='box-none'
      style={{
        paddingLeft: insets.left + layout.screenMargin,
        paddingRight: insets.right + layout.screenMargin,
        paddingBottom: insets.bottom + 8,
      }}
    >
      <Animated.View
        pointerEvents={isSliding ? "none" : "box-none"}
        style={[styles.info, wide && styles.infoWide, asideStyle]}
      >
        {hasChapters ? (
          <>
            <PressableScale
              onPress={onOpenChapters}
              accessibilityRole='button'
              accessibilityLabel={t("chapters.open")}
              accessibilityValue={
                chapterName ? { text: chapterName } : undefined
              }
              style={styles.chapter}
            >
              <TideText
                variant='caption'
                color='textBody'
                numberOfLines={1}
                style={styles.chapterName}
              >
                {chapterName ?? t("chapters.title")}
              </TideText>
              <TideIcon name='chevronRight' size={12} color={tide.textBody} />
            </PressableScale>
            <PlayerIconButton
              icon='backward'
              size={18}
              accessibilityLabel={t("player.previous_chapter")}
              onPress={goToPreviousChapter}
              disabled={!hasPreviousChapter}
            />
            <PlayerIconButton
              icon='forward'
              size={18}
              accessibilityLabel={t("player.next_chapter")}
              onPress={goToNextChapter}
              disabled={!hasNextChapter}
            />
          </>
        ) : null}
        <View style={styles.spacer} pointerEvents='none' />
        {seekable && clockStarted ? (
          <TideText
            variant='caption'
            color='textBody'
            numberOfLines={1}
            tabular
          >
            {t("player.ends_at", { time: finishTime(remainingTime) })}
          </TideText>
        ) : null}
      </Animated.View>

      {wide ? (
        <View style={styles.inline}>
          {elapsed}
          <View style={styles.grow}>{scrubber}</View>
          {remaining}
        </View>
      ) : (
        <>
          {scrubber}
          <View style={styles.times} pointerEvents='none'>
            {elapsed}
            {remaining}
          </View>
        </>
      )}

      <Animated.View
        pointerEvents={isSliding ? "none" : "box-none"}
        style={[wide ? styles.actionsWide : styles.actions, asideStyle]}
      >
        <PlayerActions actions={actions} wide={wide} />
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  info: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 24,
  },
  chapter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: PLAYER_CHROME.TARGET,
    flexShrink: 1,
    paddingRight: 8,
  },
  chapterName: { flexShrink: 1 },
  spacer: { flexGrow: 1, minWidth: 12 },
  inline: { flexDirection: "row", alignItems: "center", gap: 14 },
  grow: { flex: 1 },
  times: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: -8,
  },
  time: { fontWeight: "500" },
  unknown: { opacity: 0 },
  actions: { marginTop: 2 },
  // Low screens: the targets keep their height and share the empty part of it.
  infoWide: { marginBottom: -12 },
  actionsWide: { marginTop: -6 },
});
