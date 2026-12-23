import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useAtomValue } from "jotai";
import { type FC, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  StyleSheet,
  TVFocusGuideView,
  View,
  type ViewInstance,
} from "react-native";
import Animated from "react-native-reanimated";
import { tide, withAlpha } from "@/design/colors";
import { CardImage } from "@/design/components/CardImage";
import { useNextEpisodeCountdown } from "@/features/player/controls/hooks/useNextEpisodeCountdown";
import { apiAtom } from "@/providers/JellyfinProvider";
import { episodePosition } from "@/utils/media/format";
import { fromJellyfin } from "@/utils/media/fromJellyfin";
import { scaleSize } from "@/utils/scaleSize";
import { useAboveControlsStyle } from "./hooks/useAboveControlsStyle";
import { TVPill } from "./TVPill";
import { TVText } from "./TVText";

const THUMB_WIDTH = scaleSize(300);

export interface TVNextEpisodeCountdownProps {
  /** Not always an episode: a play queue can line up a movie. */
  nextItem: BaseItemDto;
  show: boolean;
  /** False: a plain offer that never plays by itself. */
  autoAdvance: boolean;
  remainingMs: number;
  isPlaying: boolean;
  itemId?: string | null;
  onFinish: () => void;
  onPlayNext: () => void;
  /** Stays with this episode: the card goes and nothing plays by itself. */
  onDecline: () => void;
  /** 0 while the controls are away. */
  controlsHeight: number;
  refSetter?: (ref: ViewInstance | null) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  hasTVPreferredFocus?: boolean;
  /** Where Down goes from the last button. */
  downDestination?: ViewInstance | null;
}

/** What comes next, near the end of this one. Its buttons stand over each other, as left and right seek. */
export const TVNextEpisodeCountdown: FC<TVNextEpisodeCountdownProps> = ({
  nextItem,
  show,
  autoAdvance,
  remainingMs,
  isPlaying,
  itemId,
  onFinish,
  onPlayNext,
  onDecline,
  controlsHeight,
  refSetter,
  onFocus,
  onBlur,
  hasTVPreferredFocus = true,
  downDestination,
}) => {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const position = useAboveControlsStyle(controlsHeight);
  const fillStyle = useNextEpisodeCountdown({
    show,
    autoAdvance,
    remainingMs,
    isPlaying,
    itemId,
    onFinish,
  });
  const card = useMemo(
    () => fromJellyfin(nextItem, { api, t, wideWidth: THUMB_WIDTH }),
    [nextItem, api, t],
  );

  if (!show) return null;

  const isEpisode = nextItem.Type === "Episode";
  const place = isEpisode
    ? episodePosition(t, nextItem.ParentIndexNumber, nextItem.IndexNumber)
    : nextItem.ProductionYear?.toString();

  return (
    <Animated.View
      style={[styles.container, position]}
      pointerEvents='box-none'
    >
      <View style={styles.card}>
        <View style={styles.about}>
          {card ? (
            <View style={styles.thumb}>
              <CardImage image={card.wide} radius={scaleSize(14)} />
            </View>
          ) : null}
          <View style={styles.text}>
            <TVText variant='caption' color='text2' numberOfLines={1}>
              {[t(isEpisode ? "player.next_episode" : "player.up_next"), place]
                .filter(Boolean)
                .join(" · ")}
            </TVText>
            <TVText variant='heading' numberOfLines={2}>
              {nextItem.Name}
            </TVText>
          </View>
        </View>
        {autoAdvance ? (
          <View style={styles.track}>
            <Animated.View style={[styles.fill, fillStyle]} />
          </View>
        ) : null}
        <TVPill
          icon='play'
          label={t("player.play")}
          onPress={onPlayNext}
          refSetter={refSetter}
          onFocus={onFocus}
          onBlur={onBlur}
          hasTVPreferredFocus={hasTVPreferredFocus}
        />
        <TVPill
          look='bare'
          label={t("player.keep_watching")}
          onPress={onDecline}
          onFocus={onFocus}
          onBlur={onBlur}
        />
      </View>
      {downDestination ? (
        <TVFocusGuideView
          destinations={[downDestination]}
          style={styles.guide}
        />
      ) : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: { position: "absolute", right: scaleSize(96), zIndex: 100 },
  card: {
    width: scaleSize(680),
    gap: scaleSize(16),
    padding: scaleSize(24),
    borderRadius: scaleSize(28),
    borderWidth: scaleSize(2),
    borderColor: tide.outline,
    backgroundColor: withAlpha(tide.sheet, 0.94),
  },
  about: { flexDirection: "row", alignItems: "center", gap: scaleSize(24) },
  thumb: { width: THUMB_WIDTH },
  text: { flex: 1, minWidth: 0, gap: scaleSize(8) },
  track: {
    height: scaleSize(6),
    borderRadius: scaleSize(3),
    overflow: "hidden",
    backgroundColor: tide.track,
  },
  fill: { height: "100%", backgroundColor: tide.accent },
  guide: { height: 1, width: "100%" },
});
