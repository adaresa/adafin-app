import { useQuery } from "@tanstack/react-query";
import { Image, type ImageSource } from "expo-image";
import { StyleSheet, View } from "react-native";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import {
  MediaType,
  type MovieDetails,
  type TvDetails,
} from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";

const LOGO_SIZE = 15;

/** What critics, audiences and TMDB's voters make of a title. */
export function SeerrScores({
  details,
  mediaType,
}: {
  details: MovieDetails | TvDetails;
  mediaType: MediaType;
}) {
  const { seerrApi } = useSeerr();
  const { data } = useQuery({
    queryKey: ["seerr", details.id, mediaType, "ratings"],
    queryFn: async () =>
      mediaType === MediaType.MOVIE
        ? seerrApi?.movieRatings(details.id)
        : seerrApi?.tvRatings(details.id),
    staleTime: (5).minutesToMilliseconds(),
    retry: false,
    enabled: !!seerrApi,
  });
  const scores: {
    key: string;
    name: string;
    logo: ImageSource;
    text: string;
  }[] = [];
  if (data?.criticsRating && data.criticsScore) {
    scores.push({
      key: "critics",
      name: "Rotten Tomatoes",
      logo:
        data.criticsRating === "Rotten"
          ? require("@/assets/images/rt_rotten.svg")
          : require("@/assets/images/rt_fresh.svg"),
      text: `${data.criticsScore}%`,
    });
  }
  if (data?.audienceRating && data.audienceScore) {
    scores.push({
      key: "audience",
      name: "Popcornmeter",
      logo:
        data.audienceRating === "Spilled"
          ? require("@/assets/images/rt_aud_rotten.svg")
          : require("@/assets/images/rt_aud_fresh.svg"),
      text: `${data.audienceScore}%`,
    });
  }
  if (details.voteCount && details.voteAverage !== undefined) {
    scores.push({
      key: "tmdb",
      name: "TMDB",
      logo: require("@/assets/images/tmdb_logo.svg"),
      text: `${Math.round(details.voteAverage * 10)}%`,
    });
  }
  if (scores.length === 0) return null;
  return (
    <View style={styles.row}>
      {scores.map((score) => (
        <View
          key={score.key}
          style={styles.score}
          accessible
          accessibilityLabel={`${score.name}, ${score.text}`}
        >
          <Image source={score.logo} style={styles.logo} contentFit='contain' />
          <TideText variant='secondary' color='textBody' tabular>
            {score.text}
          </TideText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 16,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 14,
  },
  score: { flexDirection: "row", alignItems: "center", gap: 6 },
  logo: { width: LOGO_SIZE, height: LOGO_SIZE },
});
