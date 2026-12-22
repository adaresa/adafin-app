import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated from "react-native-reanimated";
import { MUSIC_TRACK_ARTWORK } from "@/constants/Music";
import { tide, withAlpha } from "@/design/colors";
import { usePressFeedback } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { useTideHaptic } from "@/design/haptics";
import { layout, radii, sizes } from "@/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";
import { AnimatedEqualizer } from "@/features/music/AnimatedEqualizer";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { formatDuration } from "@/utils/time";
import { MusicArtwork } from "./MusicArtwork";
import { artistLine } from "./trackList";
import { useTrackRow } from "./useTrackRow";
import { type TrackStorage, useTrackStorage } from "./useTrackStorage";

/** From this text size a long title gets a second line. */
const TWO_LINE_SCALE = 1.2;

export interface MusicTrackItemProps {
  track: BaseItemDto;
  /** Its place in the list, shown instead of the cover without `showArtwork`. */
  index?: number;
  queue?: BaseItemDto[];
  showArtwork?: boolean;
  /** Under the title; the track's artists by default, null for nothing. */
  detail?: string | null;
  /** Off where every song is on the phone, and the mark says nothing. */
  showDownloaded?: boolean;
  onOptionsPress?: (track: BaseItemDto) => void;
}

type RowState = Pick<
  ReturnType<typeof useTrackRow>,
  "playTrack" | "isCurrent" | "isPlaying" | "isLoading" | "unavailable"
>;

/**
 * A song in a list. The player tells every row of every second that passes,
 * so what is drawn is a memoised row that only follows this track's own state.
 */
export function MusicTrackItem(props: MusicTrackItemProps) {
  const state = useTrackRow(props.track);
  const storage = useTrackStorage(props.track.Id);
  return <TrackRow {...props} {...state} storage={storage} />;
}

const TrackRow = memo(function TrackRow({
  track,
  index,
  queue,
  showArtwork = true,
  detail,
  showDownloaded = true,
  onOptionsPress,
  playTrack,
  isCurrent,
  isPlaying,
  isLoading,
  unavailable,
  storage,
}: MusicTrackItemProps & RowState & { storage: TrackStorage }) {
  const { t } = useTranslation();
  const downloaded = showDownloaded && storage === "downloaded";
  const api = useAtomValue(apiAtom);
  const { fontScale } = useWindowDimensions();
  const haptic = useTideHaptic("select");
  // The whole row lights under a finger, the options button's side too.
  const feedback = usePressFeedback(undefined, tide.surface);

  const imageUrl = useMemo(
    () =>
      showArtwork
        ? getItemImageUrl(api, track, "album", {
            width: MUSIC_TRACK_ARTWORK,
            height: MUSIC_TRACK_ARTWORK,
          })
        : null,
    [api, track, showArtwork],
  );
  const subtitle = detail === undefined ? artistLine(track) : detail;
  const length = track.RunTimeTicks ? formatDuration(track.RunTimeTicks) : "";
  const lines = fontScale >= TWO_LINE_SCALE ? 2 : 1;
  const openOptions = onOptionsPress
    ? () => {
        haptic();
        onOptionsPress(track);
      }
    : undefined;

  return (
    <Animated.View
      style={[styles.row, feedback.style, unavailable && styles.unavailable]}
    >
      <Pressable
        onPress={() => playTrack(track, queue)}
        onLongPress={openOptions}
        onPressIn={feedback.pressIn}
        onPressOut={feedback.pressOut}
        disabled={unavailable}
        style={[styles.main, !openOptions && styles.mainAlone]}
        accessibilityRole='button'
        accessibilityLabel={[
          track.Name,
          subtitle,
          length,
          downloaded ? t("music.track_options.downloaded") : undefined,
        ]
          .filter(Boolean)
          .join(", ")}
        accessibilityState={{ selected: isCurrent, disabled: unavailable }}
      >
        {showArtwork ? (
          <View>
            <MusicArtwork
              size={MUSIC_TRACK_ARTWORK}
              kind='track'
              uri={imageUrl}
              radius={radii.imageSmall}
            />
            {isCurrent || isLoading ? (
              <View style={styles.overArtwork}>
                <NowMark loading={isLoading} playing={isPlaying} />
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.number}>
            {isCurrent || isLoading ? (
              <NowMark loading={isLoading} playing={isPlaying} />
            ) : (
              <TideText
                variant='bodySmall'
                color='text3'
                tabular
                numberOfLines={1}
                maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
              >
                {index}
              </TideText>
            )}
          </View>
        )}

        <View style={styles.text}>
          <TideText
            variant='rowTitle'
            color={isCurrent ? "accentText" : "text"}
            numberOfLines={lines}
          >
            {track.Name}
          </TideText>
          {subtitle ? (
            <TideText
              variant='secondary'
              color='text2'
              numberOfLines={1}
              style={styles.detail}
            >
              {subtitle}
            </TideText>
          ) : null}
        </View>

        {storage === "downloading" ? (
          <ActivityIndicator size='small' color={tide.text2} />
        ) : downloaded ? (
          <TideIcon name='downloaded' size={15} color={tide.text3} />
        ) : null}
        {length ? (
          <TideText
            variant='caption'
            color='text3'
            tabular
            maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
          >
            {length}
          </TideText>
        ) : null}
      </Pressable>
      {openOptions ? (
        <Pressable
          onPress={openOptions}
          style={({ pressed }) => [styles.options, pressed && styles.pressed]}
          accessibilityRole='button'
          accessibilityLabel={t("music.options_for", { name: track.Name })}
        >
          <TideIcon name='more' size={18} color={tide.text2} />
        </Pressable>
      ) : null}
    </Animated.View>
  );
});

/** The song's bars, or a spinner until it starts. */
function NowMark({ loading, playing }: { loading: boolean; playing: boolean }) {
  return loading ? (
    <ActivityIndicator size='small' color={tide.text} />
  ) : (
    <AnimatedEqualizer playing={playing} />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  unavailable: { opacity: 0.45 },
  main: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: layout.screenMargin,
    paddingVertical: 7,
    minHeight: 56,
  },
  mainAlone: { paddingRight: layout.screenMargin },
  overArtwork: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.imageSmall,
    backgroundColor: withAlpha(tide.bg, 0.62),
  },
  number: { width: 26, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, minWidth: 0 },
  detail: { marginTop: 1 },
  options: {
    width: sizes.minTarget + 4,
    height: sizes.minTarget + 4,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 4,
  },
  pressed: { opacity: 0.5 },
});
