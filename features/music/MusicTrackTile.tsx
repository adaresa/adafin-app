import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { tide, withAlpha } from "@/design/colors";
import { radii, sizes } from "@/design/space";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { AnimatedEqualizer } from "./AnimatedEqualizer";
import { MusicTile } from "./MusicTile";
import { artistLine } from "./trackList";
import { useTrackRow } from "./useTrackRow";

/** A song as its cover, on the Recently played shelf: a tap plays it, a hold opens its options. */
export function MusicTrackTile({
  track,
  queue,
  width = sizes.posterWidth,
  onOptionsPress,
}: {
  track: BaseItemDto;
  queue: BaseItemDto[];
  width?: number;
  onOptionsPress: (track: BaseItemDto) => void;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const { playTrack, isCurrent, isPlaying, isLoading, unavailable } =
    useTrackRow(track);
  const imageUrl = useMemo(
    () => getItemImageUrl(api, track, "album", { width, height: width }),
    [api, track, width],
  );
  return (
    <View style={unavailable && styles.unavailable}>
      <MusicTile
        kind='track'
        width={width}
        title={track.Name ?? ""}
        detail={artistLine(track)}
        uri={imageUrl}
        playing={isCurrent}
        overlay={
          isCurrent || isLoading ? (
            <View style={styles.now}>
              {isLoading ? (
                <ActivityIndicator size='small' color={tide.text} />
              ) : (
                <AnimatedEqualizer playing={isPlaying} height={12} />
              )}
            </View>
          ) : null
        }
        accessibilityHint={t("music.hold_for_options")}
        onPress={() => {
          if (!unavailable) playTrack(track, queue);
        }}
        onLongPress={() => onOptionsPress(track)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  unavailable: { opacity: 0.45 },
  now: {
    position: "absolute",
    right: 8,
    bottom: 8,
    minWidth: 30,
    height: 28,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.capsule,
    backgroundColor: withAlpha(tide.bg, 0.78),
  },
});
