import { Ionicons } from "@expo/vector-icons";
import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  BaseItemKind,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { useSegments } from "expo-router";
import { useAtom } from "jotai";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Animated,
  Easing,
  FlatList,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image, prefetchServerImage } from "@/components/common/ServerImage";
import { Text } from "@/components/common/Text";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { Loader } from "@/components/Loader";
import { TVPosterCard } from "@/components/tv/TVPosterCard";
import { TV_DETAIL_OVERVIEW_MAX_WIDTH_RATIO } from "@/constants/TVDetailLayout";
import { useScaledTVPosterSizes } from "@/constants/TVPosterSizes";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { useScaledTVTypography } from "@/constants/TVTypography";
import useRouter from "@/hooks/useAppRouter";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { getUserItemData } from "@/utils/jellyfin/user-library/getUserItemData";

const HORIZONTAL_PADDING = 80;
const TOP_PADDING = 140;
const ACTOR_IMAGE_SIZE = 250;
const SCALE_PADDING = 20;

interface TVActorPageProps {
  personId: string;
}

/** The person's first 20 films or series, newest first. */
const fetchFilmography = async (
  api: Api | null,
  userId: string | undefined,
  personId: string,
  type: BaseItemKind,
) => {
  if (!api || !userId) return [];

  const response = await getLibraryApi(api).getItems({
    userId,
    personIds: [personId],
    startIndex: 0,
    limit: 20,
    sortOrder: ["Descending", "Descending", "Ascending"],
    includeItemTypes: [type],
    recursive: true,
    fields: ["ParentId", "PrimaryImageAspectRatio"],
    sortBy: ["PremiereDate", "ProductionYear", "SortName"],
    collapseBoxSetItems: false,
  });

  return response.data.Items || [];
};

const fadeTo = (value: Animated.Value, toValue: number) =>
  Animated.timing(value, {
    toValue,
    duration: 500,
    easing: Easing.inOut(Easing.quad),
    useNativeDriver: true,
  });

export const TVActorPage: React.FC<TVActorPageProps> = ({ personId }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const router = useRouter();
  const { showItemActions } = useTVItemActionModal();
  const segments = useSegments();
  const from = (segments as string[])[2] || "(home)";
  const posterSizes = useScaledTVPosterSizes();
  const typography = useScaledTVTypography();
  const sizes = useScaledTVSizes();
  const ITEM_GAP = sizes.gaps.item;

  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);

  const [focusedItem, setFocusedItem] = useState<BaseItemDto | null>(null);

  const { data: item, isLoading: isLoadingActor } = useQuery({
    queryKey: ["item", personId],
    queryFn: async () =>
      await getUserItemData({
        api,
        userId: user?.Id,
        itemId: personId,
      }),
    enabled: !!personId && !!api,
    staleTime: 60,
  });

  const { data: movies = [], isLoading: isLoadingMovies } = useQuery({
    queryKey: ["actor", "movies", personId],
    queryFn: () => fetchFilmography(api, user?.Id, personId, "Movie"),
    enabled: !!personId && !!api && !!user?.Id,
    staleTime: 60,
  });

  const { data: series = [], isLoading: isLoadingSeries } = useQuery({
    queryKey: ["actor", "series", personId],
    queryFn: () => fetchFilmography(api, user?.Id, personId, "Series"),
    enabled: !!personId && !!api && !!user?.Id,
    staleTime: 60,
  });

  // The focused filmography item's backdrop, so it follows the focus.
  const backdropUrl = useMemo(() => {
    const itemForBackdrop = focusedItem ?? movies[0] ?? series[0];
    if (!itemForBackdrop) return null;
    return getItemImageUrl(api, itemForBackdrop, "backdrop", {
      width: windowWidth,
      height: windowHeight,
    });
  }, [api, focusedItem, movies, series, windowWidth, windowHeight]);

  // Two alternating layers, so a backdrop change crossfades.
  const [activeLayer, setActiveLayer] = useState<0 | 1>(0);
  const [layer0Url, setLayer0Url] = useState<string | null>(null);
  const [layer1Url, setLayer1Url] = useState<string | null>(null);
  const layer0Opacity = useRef(new Animated.Value(1)).current;
  const layer1Opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let isCancelled = false;

    // A film with no image takes the previous film's backdrop away with it,
    // as jellyfin-web clears its backdrop.
    if (!backdropUrl) {
      Animated.parallel([
        fadeTo(layer0Opacity, 0),
        fadeTo(layer1Opacity, 0),
      ]).start(() => {
        if (isCancelled) return;
        setLayer0Url(null);
        setLayer1Url(null);
      });
      return () => {
        isCancelled = true;
      };
    }

    const performCrossfade = async () => {
      // Disk-only prefetch to avoid pinning large backdrops in memory cache.
      try {
        await prefetchServerImage(backdropUrl, api?.basePath, "disk");
      } catch {}

      if (isCancelled) return;

      const incomingLayer = activeLayer === 0 ? 1 : 0;
      const incomingOpacity =
        incomingLayer === 0 ? layer0Opacity : layer1Opacity;
      const outgoingOpacity =
        incomingLayer === 0 ? layer1Opacity : layer0Opacity;

      if (incomingLayer === 0) {
        setLayer0Url(backdropUrl);
      } else {
        setLayer1Url(backdropUrl);
      }

      await new Promise((resolve) => setTimeout(resolve, 50));

      if (isCancelled) return;

      Animated.parallel([
        fadeTo(incomingOpacity, 1),
        fadeTo(outgoingOpacity, 0),
      ]).start(() => {
        if (!isCancelled) {
          setActiveLayer(incomingLayer);
        }
      });
    };

    performCrossfade();

    return () => {
      isCancelled = true;
    };
  }, [backdropUrl, api?.basePath]);

  const actorImageUrl = useMemo(
    () =>
      getItemImageUrl(api, item, "primary", {
        width: ACTOR_IMAGE_SIZE,
        height: ACTOR_IMAGE_SIZE,
      }),
    [api, item],
  );

  const handleItemPress = useCallback(
    (filmItem: BaseItemDto) => {
      const navigation = getItemNavigation(filmItem, from);
      router.push(navigation as any);
    },
    [from, router],
  );

  const getItemLayout = useCallback(
    (_data: ArrayLike<BaseItemDto> | null | undefined, index: number) => ({
      length: posterSizes.poster + ITEM_GAP,
      offset: (posterSizes.poster + ITEM_GAP) * index,
      index,
    }),
    [],
  );

  const renderMovieItem = useCallback(
    ({ item: filmItem, index }: { item: BaseItemDto; index: number }) => (
      <View style={{ marginRight: ITEM_GAP }}>
        <TVPosterCard
          item={filmItem}
          orientation='vertical'
          onPress={() => handleItemPress(filmItem)}
          onLongPress={() => showItemActions(filmItem)}
          onFocus={() => setFocusedItem(filmItem)}
          hasTVPreferredFocus={index === 0}
          width={posterSizes.poster}
        />
      </View>
    ),
    [handleItemPress, showItemActions, posterSizes.poster],
  );

  const renderSeriesItem = useCallback(
    ({ item: filmItem, index }: { item: BaseItemDto; index: number }) => (
      <View style={{ marginRight: ITEM_GAP }}>
        <TVPosterCard
          item={filmItem}
          orientation='vertical'
          onPress={() => handleItemPress(filmItem)}
          onLongPress={() => showItemActions(filmItem)}
          onFocus={() => setFocusedItem(filmItem)}
          hasTVPreferredFocus={movies.length === 0 && index === 0}
          width={posterSizes.poster}
        />
      </View>
    ),
    [handleItemPress, showItemActions, posterSizes.poster, movies.length],
  );

  if (isLoadingActor) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#000000",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Loader />
      </View>
    );
  }

  if (!item?.Id) return null;

  return (
    <View style={{ flex: 1, backgroundColor: "#000000" }}>
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
        }}
      >
        <Animated.View
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            opacity: layer0Opacity,
          }}
        >
          {layer0Url ? (
            <Image
              source={{ uri: layer0Url }}
              style={{ width: "100%", height: "100%" }}
              contentFit='cover'
            />
          ) : (
            <View style={{ flex: 1, backgroundColor: "#1a1a1a" }} />
          )}
        </Animated.View>
        <Animated.View
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            opacity: layer1Opacity,
          }}
        >
          {layer1Url ? (
            <Image
              source={{ uri: layer1Url }}
              style={{ width: "100%", height: "100%" }}
              contentFit='cover'
            />
          ) : (
            <View style={{ flex: 1, backgroundColor: "#1a1a1a" }} />
          )}
        </Animated.View>
        <LinearGradient
          colors={["rgba(0,0,0,0.3)", "rgba(0,0,0,0.7)", "rgba(0,0,0,0.95)"]}
          locations={[0, 0.4, 1]}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: "100%",
          }}
        />
      </View>

      <ScrollView
        style={{
          flex: 1,
        }}
        contentContainerStyle={{
          paddingTop: insets.top + TOP_PADDING,
          paddingHorizontal: insets.left + HORIZONTAL_PADDING,
          paddingBottom: 60,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            marginBottom: 48,
          }}
        >
          <View
            style={{
              width: ACTOR_IMAGE_SIZE,
              height: ACTOR_IMAGE_SIZE,
              borderRadius: ACTOR_IMAGE_SIZE / 2,
              overflow: "hidden",
              backgroundColor: "rgba(255,255,255,0.1)",
              marginRight: 50,
              borderWidth: 3,
              borderColor: "rgba(255,255,255,0.2)",
            }}
          >
            {actorImageUrl ? (
              <Image
                source={{ uri: actorImageUrl }}
                style={{ width: "100%", height: "100%" }}
                contentFit='cover'
              />
            ) : (
              <View
                style={{
                  flex: 1,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Ionicons
                  name='person'
                  size={80}
                  color='rgba(255,255,255,0.4)'
                />
              </View>
            )}
          </View>

          <View style={{ flex: 1, justifyContent: "center" }}>
            <Text
              style={{
                fontSize: typography.title,
                fontWeight: "bold",
                color: "#FFFFFF",
                marginBottom: 8,
              }}
              numberOfLines={2}
            >
              {item.Name}
            </Text>

            {item.ProductionYear && (
              <Text
                style={{
                  fontSize: typography.callout,
                  color: "#9CA3AF",
                  marginBottom: 16,
                }}
              >
                {item.ProductionYear}
              </Text>
            )}

            {item.Overview && (
              <Text
                style={{
                  fontSize: typography.body,
                  color: "#D1D5DB",
                  lineHeight: typography.body * 1.4,
                  maxWidth: windowWidth * TV_DETAIL_OVERVIEW_MAX_WIDTH_RATIO,
                }}
                numberOfLines={4}
              >
                {item.Overview}
              </Text>
            )}
          </View>
        </View>

        <View style={{ flex: 1, overflow: "visible" }}>
          {isLoadingMovies ? (
            <View
              style={{
                height: 300,
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <Loader />
            </View>
          ) : (
            movies.length > 0 && (
              <View style={{ marginBottom: 32 }}>
                <Text
                  style={{
                    fontSize: typography.heading,
                    fontWeight: "600",
                    color: "#FFFFFF",
                    marginBottom: 16,
                    marginLeft: SCALE_PADDING,
                  }}
                >
                  {t("item_card.movies")}
                </Text>
                <FlatList
                  horizontal
                  data={movies}
                  keyExtractor={(filmItem) => filmItem.Id!}
                  renderItem={renderMovieItem}
                  showsHorizontalScrollIndicator={false}
                  initialNumToRender={6}
                  maxToRenderPerBatch={4}
                  windowSize={5}
                  removeClippedSubviews={false}
                  getItemLayout={getItemLayout}
                  style={{ overflow: "visible" }}
                  contentContainerStyle={{
                    paddingVertical: SCALE_PADDING,
                    paddingHorizontal: SCALE_PADDING,
                  }}
                />
              </View>
            )
          )}

          {isLoadingSeries ? (
            <View
              style={{
                height: 300,
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <Loader />
            </View>
          ) : (
            series.length > 0 && (
              <View>
                <Text
                  style={{
                    fontSize: typography.heading,
                    fontWeight: "600",
                    color: "#FFFFFF",
                    marginBottom: 16,
                    marginLeft: SCALE_PADDING,
                  }}
                >
                  {t("item_card.shows")}
                </Text>
                <FlatList
                  horizontal
                  data={series}
                  keyExtractor={(filmItem) => filmItem.Id!}
                  renderItem={renderSeriesItem}
                  showsHorizontalScrollIndicator={false}
                  initialNumToRender={6}
                  maxToRenderPerBatch={4}
                  windowSize={5}
                  removeClippedSubviews={false}
                  getItemLayout={getItemLayout}
                  style={{ overflow: "visible" }}
                  contentContainerStyle={{
                    paddingVertical: SCALE_PADDING,
                    paddingHorizontal: SCALE_PADDING,
                  }}
                />
              </View>
            )
          )}

          {!isLoadingMovies &&
            !isLoadingSeries &&
            movies.length === 0 &&
            series.length === 0 && (
              <Text
                style={{
                  color: "#737373",
                  fontSize: typography.callout,
                  marginLeft: SCALE_PADDING,
                }}
              >
                {t("common.no_results")}
              </Text>
            )}
        </View>
      </ScrollView>
    </View>
  );
};
