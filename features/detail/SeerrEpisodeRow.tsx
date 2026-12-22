import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { aspect, radii } from "@/design/space";
import type { SeasonWithEpisodes } from "@/features/seerr/types";

type Episode = NonNullable<SeasonWithEpisodes["episodes"]>[number];

const STILL_WIDTH = 124;

/** One episode of a Seerr season: its still, number and name, air date and overview. */
export function SeerrEpisodeRow({
  episode,
  still,
  airDate,
}: {
  episode: Episode;
  still?: string;
  airDate?: string;
}) {
  // The URL that failed rather than a flag: the still moves to Seerr's image cache once the
  // server's public settings are in, and the new URL deserves a try of its own.
  const [failedStill, setFailedStill] = useState<string>();
  return (
    <View style={styles.row}>
      <View style={styles.head}>
        <View style={styles.still}>
          {still && still !== failedStill ? (
            <Image
              source={{ uri: still }}
              cachePolicy='memory-disk'
              contentFit='cover'
              style={StyleSheet.absoluteFill}
              onError={() => setFailedStill(still)}
            />
          ) : (
            <TideIcon name='show' size={20} color={tide.text3} />
          )}
        </View>
        <View style={styles.text}>
          <TideText variant='rowTitle' numberOfLines={2}>
            {`${episode.episodeNumber}. ${episode.name}`}
          </TideText>
          {airDate ? (
            <TideText variant='caption' color='text2'>
              {airDate}
            </TideText>
          ) : null}
        </View>
      </View>
      {episode.overview ? (
        <TideText variant='secondary' color='text2'>
          {episode.overview}
        </TideText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: 12, gap: 9 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  still: {
    width: STILL_WIDTH,
    aspectRatio: aspect.landscape,
    borderRadius: radii.imageSmall,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.surface,
  },
  text: { flex: 1, minWidth: 0, gap: 3 },
});
