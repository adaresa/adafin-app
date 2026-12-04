import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { Animated, FlatList, Pressable, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { Text } from "@/components/common/Text";
import { useTVFocusAnimation } from "@/components/tv/hooks/useTVFocusAnimation";
import { TVSeerrPosterCard } from "@/components/tv/TVSeerrPosterCard";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { useScaledTVTypography } from "@/constants/TVTypography";
import type {
  MovieResult,
  PersonResult,
  TvResult,
} from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";

const SCALE_PADDING = 20;

interface TVSeerrPersonPosterProps {
  item: PersonResult;
  onPress: () => void;
}

const TVSeerrPersonPoster: React.FC<TVSeerrPersonPosterProps> = ({
  item,
  onPress,
}) => {
  const typography = useScaledTVTypography();
  const { seerrApi } = useSeerr();
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation();

  const posterUrl = item.profilePath
    ? seerrApi?.imageProxy(item.profilePath, "w185")
    : null;

  return (
    <Pressable onPress={onPress} onFocus={handleFocus} onBlur={handleBlur}>
      <Animated.View
        style={[
          animatedStyle,
          {
            width: 160,
            alignItems: "center",
            shadowColor: "#fff",
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: focused ? 0.4 : 0,
            shadowRadius: focused ? 12 : 0,
          },
        ]}
      >
        <View
          style={{
            width: 140,
            height: 140,
            borderRadius: 70,
            overflow: "hidden",
            backgroundColor: "rgba(255,255,255,0.1)",
            borderWidth: focused ? 3 : 0,
            borderColor: "#fff",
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
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <Ionicons name='person' size={56} color='rgba(255,255,255,0.4)' />
            </View>
          )}
        </View>
        <Text
          style={{
            fontSize: typography.callout,
            color: focused ? "#fff" : "rgba(255,255,255,0.9)",
            fontWeight: "600",
            marginTop: 12,
            textAlign: "center",
          }}
          numberOfLines={2}
        >
          {item.name}
        </Text>
      </Animated.View>
    </Pressable>
  );
};

interface TVSeerrSectionProps<T> {
  title: string;
  items: T[];
  renderCard: (item: T) => React.ReactElement;
}

function TVSeerrSection<T extends { id: number }>({
  title,
  items,
  renderCard,
}: TVSeerrSectionProps<T>) {
  const typography = useScaledTVTypography();
  const sizes = useScaledTVSizes();
  if (!items || items.length === 0) return null;

  return (
    <View style={{ marginBottom: 24 }}>
      <Text
        style={{
          fontSize: typography.heading,
          fontWeight: "bold",
          color: "#FFFFFF",
          marginBottom: 16,
          marginLeft: sizes.padding.horizontal,
        }}
      >
        {title}
      </Text>
      <FlatList
        horizontal
        data={items}
        keyExtractor={(item) => item.id.toString()}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: sizes.padding.horizontal,
          paddingVertical: SCALE_PADDING,
          gap: 20,
        }}
        style={{ overflow: "visible" }}
        renderItem={({ item }) => renderCard(item)}
      />
    </View>
  );
}

export interface TVSeerrSearchResultsProps {
  movieResults: MovieResult[];
  tvResults: TvResult[];
  personResults: PersonResult[];
  loading: boolean;
  noResults: boolean;
  searchQuery: string;
  onMoviePress: (item: MovieResult) => void;
  onTvPress: (item: TvResult) => void;
  onPersonPress: (item: PersonResult) => void;
}

export const TVSeerrSearchResults: React.FC<TVSeerrSearchResultsProps> = ({
  movieResults,
  tvResults,
  personResults,
  loading,
  noResults,
  searchQuery,
  onMoviePress,
  onTvPress,
  onPersonPress,
}) => {
  const { t } = useTranslation();
  const typography = useScaledTVTypography();

  if (loading) {
    return null;
  }

  if (noResults && searchQuery.length > 0) {
    return (
      <View style={{ alignItems: "center", paddingTop: 40 }}>
        <Text
          style={{
            fontSize: typography.heading,
            fontWeight: "bold",
            color: "#FFFFFF",
            marginBottom: 8,
          }}
        >
          {t("search.no_results_found_for")}
        </Text>
        <Text
          style={{
            fontSize: typography.callout,
            color: "rgba(255,255,255,0.6)",
          }}
        >
          "{searchQuery}"
        </Text>
      </View>
    );
  }

  return (
    <View>
      {/* No hasTVPreferredFocus: the first result would take the focus from the
          native search field on every keystroke. */}
      <TVSeerrSection
        title={t("search.request_movies")}
        items={movieResults}
        renderCard={(item) => (
          <TVSeerrPosterCard
            item={item}
            onPress={() => onMoviePress(item)}
            hasTVPreferredFocus={false}
          />
        )}
      />
      <TVSeerrSection
        title={t("search.request_series")}
        items={tvResults}
        renderCard={(item) => (
          <TVSeerrPosterCard
            item={item}
            onPress={() => onTvPress(item)}
            hasTVPreferredFocus={false}
          />
        )}
      />
      <TVSeerrSection
        title={t("search.actors")}
        items={personResults}
        renderCard={(item) => (
          <TVSeerrPersonPoster
            item={item}
            onPress={() => onPersonPress(item)}
          />
        )}
      />
    </View>
  );
};
