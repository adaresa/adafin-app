import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { Text } from "@/components/common/Text";
import { GenreTags } from "@/components/GenreTags";
import { SeerrRatings } from "@/components/Ratings";
import {
  TV_DETAIL_OVERVIEW_MAX_WIDTH_RATIO,
  TV_DETAIL_POSTER_WIDTH_RATIO,
} from "@/constants/TVDetailLayout";
import { useScaledTVTypography } from "@/constants/TVTypography";
import type {
  MovieDetails,
  MovieResult,
  TvDetails,
  TvResult,
} from "@/features/seerr/types";

/** The poster on the left of the header. */
export function TVSeerrPoster({
  posterUrl,
  windowWidth,
}: {
  posterUrl: string | null | undefined;
  windowWidth: number;
}) {
  return (
    <View
      style={{
        width: windowWidth * TV_DETAIL_POSTER_WIDTH_RATIO,
        marginRight: 50,
      }}
    >
      <View
        style={{
          aspectRatio: 2 / 3,
          borderRadius: 16,
          overflow: "hidden",
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.5,
          shadowRadius: 20,
        }}
      >
        {posterUrl ? (
          <Image
            source={{ uri: posterUrl }}
            style={{ width: "100%", height: "100%" }}
            contentFit='cover'
            cachePolicy='memory-disk'
          />
        ) : (
          <View
            style={{
              flex: 1,
              backgroundColor: "rgba(255,255,255,0.1)",
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Ionicons
              name='image-outline'
              size={48}
              color='rgba(255,255,255,0.3)'
            />
          </View>
        )}
      </View>
    </View>
  );
}

interface TVSeerrSummaryProps {
  details: MovieDetails | TvDetails | undefined;
  mediaTitle: string;
  releaseYear: string | number | undefined;
  overview: string | undefined;
  windowWidth: number;
}

/** Ratings, title, year, genres and overview. */
export function TVSeerrSummary({
  details,
  mediaTitle,
  releaseYear,
  overview,
  windowWidth,
}: TVSeerrSummaryProps) {
  const typography = useScaledTVTypography();

  return (
    <>
      {details && (
        <SeerrRatings
          result={details as MovieDetails | TvDetails | MovieResult | TvResult}
        />
      )}

      <Text
        style={{
          fontSize: typography.display,
          fontWeight: "bold",
          color: "#FFFFFF",
          marginTop: 8,
          marginBottom: 12,
        }}
        numberOfLines={2}
      >
        {mediaTitle}
      </Text>

      <Text
        style={{
          fontSize: typography.body,
          color: "rgba(255,255,255,0.7)",
          marginBottom: 16,
        }}
      >
        {releaseYear}
      </Text>

      {details?.genres && details.genres.length > 0 && (
        <View style={{ marginBottom: 24 }}>
          <GenreTags genres={details.genres.flatMap((g) => g.name ?? [])} />
        </View>
      )}

      {overview && (
        <BlurView
          intensity={10}
          tint='light'
          style={{
            borderRadius: 8,
            overflow: "hidden",
            maxWidth: windowWidth * TV_DETAIL_OVERVIEW_MAX_WIDTH_RATIO,
            marginBottom: 32,
          }}
        >
          <View
            style={{
              padding: 16,
              backgroundColor: "rgba(0,0,0,0.3)",
            }}
          >
            <Text
              style={{
                fontSize: typography.body,
                color: "#E5E7EB",
                lineHeight: 32,
              }}
              numberOfLines={4}
            >
              {overview}
            </Text>
          </View>
        </BlurView>
      )}
    </>
  );
}
