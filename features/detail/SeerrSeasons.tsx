import { Ionicons } from "@expo/vector-icons";
import { FlashList } from "@shopify/flash-list";
import {
  type QueryObserverResult,
  type RefetchOptions,
  useQuery,
} from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { useHeaderHeight } from "expo-router/react-navigation";
import { t } from "i18next";
import orderBy from "lodash/orderBy";
import type React from "react";
import { useCallback, useContext, useMemo, useState } from "react";
import { TouchableOpacity, View } from "react-native";
import Animated, {
  measure,
  scrollTo,
  useAnimatedRef,
  useAnimatedStyle,
  useDerivedValue,
} from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";
import { Text } from "@/components/common/Text";
import { ParallaxScrollContext } from "@/components/ParallaxPage";
import { ParallaxPageColors, SheetColors } from "@/constants/Colors";
import {
  SEERR_SEASON_BAND_FADE,
  SEERR_SEASON_FADE_HEIGHT,
  SEERR_SEASON_HEADER_HEIGHT,
} from "@/constants/Seerr";
import { SeerrEpisodeRow } from "@/features/detail/SeerrEpisodeRow";
import { formatSeerrDate, seerrLocaleTag } from "@/features/seerr/dates";
import SeerrStatusIcon from "@/features/seerr/SeerrStatusIcon";
import {
  seasonsWithStatus,
  unrequestedSeasons,
} from "@/features/seerr/seasons";
import type {
  MediaRequestBody,
  MovieDetails,
  TvDetails,
} from "@/features/seerr/types";
import { MediaType } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrPublicSettings } from "@/features/seerr/useSeerrPublicSettings";
import { stickyHeaderOffset } from "@/utils/stickyHeader";
import { Loader } from "../../components/Loader";

// The header of an open season while it is not pinned: one object, so the
// style is not sent again on every frame of the scroll.
const AT_REST = { transform: [{ translateY: 0 }] };
const BAND_HIDDEN = { opacity: 0 };

/** A season's episodes, one under the other as on Seerr's site. */
const SeasonEpisodes: React.FC<{
  details: TvDetails;
  seasonNumber: number;
}> = ({ details, seasonNumber }) => {
  const { seerrApi, seerrRegion: region, seerrLocale: locale } = useSeerr();

  const { data: seasonWithEpisodes, isLoading } = useQuery({
    queryKey: ["seerr", details.id, "season", seasonNumber],
    queryFn: async () => seerrApi?.tvSeason(details.id, seasonNumber),
    // Not before the Seerr client exists, or the query answers undefined.
    enabled: !!seerrApi,
  });

  if (isLoading) return <Loader />;

  const tag = seerrLocaleTag(locale, region);

  return (
    <View style={{ paddingHorizontal: 16 }}>
      {(seasonWithEpisodes?.episodes ?? []).map((episode, index) => (
        <View key={episode.id}>
          {index > 0 && (
            <View
              style={{ height: 1, backgroundColor: SheetColors.separator }}
            />
          )}
          <SeerrEpisodeRow
            episode={episode}
            still={seerrApi?.episodeStill(episode.stillPath)}
            airDate={formatSeerrDate(episode.airDate, tag)}
          />
        </View>
      ))}
    </View>
  );
};

const SeasonToggle: React.FC<{
  open: boolean;
  onPress: () => void;
  children: React.ReactNode;
}> = ({ open, onPress, children }) => (
  <TouchableOpacity
    onPress={onPress}
    accessibilityState={{ expanded: open }}
    style={{ paddingHorizontal: 16 }}
  >
    {children}
  </TouchableOpacity>
);

// An open season. Its header follows the scroll under the navigation bar down to
// the last episode; closing it there brings the season's top back under the bar.
const OpenSeason: React.FC<{
  header: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ header, onClose, children }) => {
  const page = useContext(ParallaxScrollContext);
  const scroll = page?.offset;
  const scrollView = page?.view;
  const origin = page?.origin;
  const top = useHeaderHeight();
  const blockRef = useAnimatedRef<Animated.View>();

  // The season and the content top are measured together, so the layout's lagging
  // scroll position cancels out and the live one comes from the scroll alone.
  const pushed = (scrolled: number) => {
    "worklet";
    if (!scrollView || !origin) return 0;
    const view = measure(scrollView);
    const content = measure(origin);
    const block = measure(blockRef);
    if (!view || !content || !block) return 0;
    return stickyHeaderOffset({
      viewTop: view.pageY,
      sectionOffset: block.pageY - content.pageY,
      sectionHeight: block.height,
      headerHeight: SEERR_SEASON_HEADER_HEIGHT,
      scroll: scrolled,
      top,
    });
  };

  const offset = useDerivedValue(() => (scroll ? pushed(scroll.value) : 0));

  const headerStyle = useAnimatedStyle(() =>
    offset.value === 0
      ? AT_REST
      : { transform: [{ translateY: offset.value }] },
  );

  // Pinned, the band above the header takes the page's black, fading in as the
  // header starts to follow, so no episode shows between it and the bar.
  const bandStyle = useAnimatedStyle(() =>
    offset.value === 0
      ? BAND_HIDDEN
      : { opacity: Math.min(offset.value / SEERR_SEASON_BAND_FADE, 1) },
  );

  const close = () => {
    if (scroll && scrollView) {
      scheduleOnUI(() => {
        "worklet";
        const offset = pushed(scroll.value);
        if (offset > 0) scrollTo(scrollView, 0, scroll.value - offset, false);
      });
    }
    onClose();
  };

  return (
    <Animated.View ref={blockRef}>
      <Animated.View style={[{ zIndex: 10 }, headerStyle]}>
        <Animated.View
          pointerEvents='none'
          style={[
            {
              position: "absolute",
              left: 0,
              right: 0,
              // Down behind the header: its rounded corners show the episodes under it.
              top: -top,
              bottom: 0,
              backgroundColor: ParallaxPageColors.background,
            },
            bandStyle,
          ]}
        />
        <SeasonToggle open onPress={close}>
          {header}
        </SeasonToggle>
        <Animated.View
          pointerEvents='none'
          style={[
            {
              position: "absolute",
              left: 0,
              right: 0,
              top: "100%",
              height: SEERR_SEASON_FADE_HEIGHT,
            },
            bandStyle,
          ]}
        >
          <LinearGradient
            colors={[ParallaxPageColors.background, ParallaxPageColors.clear]}
            style={{ flex: 1 }}
          />
        </Animated.View>
      </Animated.View>
      {children}
    </Animated.View>
  );
};

const SeerrSeasons: React.FC<{
  isLoading: boolean;
  details?: TvDetails;
  hasAdvancedRequest?: boolean;
  /** Whether the page offers a request at all: a season's own follows it. */
  offersRequest?: boolean;
  onAdvancedRequest?: (data: MediaRequestBody) => void;
  refetch: (
    options?: RefetchOptions | undefined,
  ) => Promise<
    QueryObserverResult<TvDetails | MovieDetails | undefined, Error>
  >;
}> = ({
  isLoading,
  details,
  refetch,
  hasAdvancedRequest,
  offersRequest = false,
  onAdvancedRequest,
}) => {
  const { requestMedia } = useSeerr();
  const [seasonStates, setSeasonStates] = useState<{ [key: number]: boolean }>(
    {},
  );
  const seasons = useMemo(
    () => (details ? seasonsWithStatus(details) : []),
    [details],
  );
  // Seerr's server settings: the specials, and requests a season at a time.
  const publicSettings = useSeerrPublicSettings();
  const specials = publicSettings?.enableSpecialEpisodes === true;
  const partial = publicSettings?.partialRequestsEnabled !== false;

  const unrequested = useMemo(
    () => (details ? unrequestedSeasons(details, { specials }) : []),
    [details, specials],
  );

  const requestSeason = useCallback(
    async (canRequest: boolean, seasonNumber: number) => {
      if (canRequest && details) {
        const body: MediaRequestBody = {
          mediaId: details.id,
          mediaType: MediaType.TV,
          tvdbId: details.externalIds?.tvdbId ?? undefined,
          seasons: [seasonNumber],
        };
        if (hasAdvancedRequest) {
          return onAdvancedRequest?.(body);
        }
        requestMedia(
          `${details.name}, ${t("seerr.season_number", { season_number: seasonNumber })}`,
          body,
          refetch,
        );
      }
    },
    [requestMedia, hasAdvancedRequest, onAdvancedRequest, refetch, details],
  );

  if (!details) return null;

  // Asking for more seasons is the page's own button, as on Seerr's site.
  const title = (
    <View className='px-4'>
      <Text className='text-lg font-bold mb-2'>{t("item_card.seasons")}</Text>
    </View>
  );

  if (isLoading)
    return (
      <View>
        {title}
        <Loader />
      </View>
    );

  return (
    <FlashList
      data={orderBy(
        // The specials only when the server shows them, and only with episodes.
        seasons.filter(
          (s) => s.seasonNumber !== 0 || (specials && s.episodeCount !== 0),
        ),
        "seasonNumber",
        "desc",
      )}
      ListHeaderComponent={() => title}
      ItemSeparatorComponent={() => <View className='h-2' />}
      renderItem={({ item: season }) => {
        const open = !!seasonStates?.[season.seasonNumber];
        // A season at a time only where the server takes it; never without request
        // rights or on a blocklisted series.
        const canRequest =
          offersRequest && partial && unrequested.includes(season.seasonNumber);
        const toggle = () =>
          setSeasonStates((prevState) => ({
            ...prevState,
            [season.seasonNumber]: !prevState?.[season.seasonNumber],
          }));
        const header = (
          <View
            style={{
              height: SEERR_SEASON_HEADER_HEIGHT,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 16,
              borderRadius: 12,
              // Opaque, so the episodes it passes over do not show through.
              backgroundColor: SheetColors.group,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                flex: 1,
              }}
            >
              <Ionicons
                name={open ? "chevron-down" : "chevron-forward"}
                size={16}
                color={SheetColors.secondaryText}
              />
              {/* Text, not tags: the iOS glass behind a tag vanishes on reload. */}
              <Text
                style={{ fontSize: 16, fontWeight: "600" }}
                numberOfLines={1}
              >
                {season.seasonNumber === 0
                  ? t("seerr.specials")
                  : t("seerr.season_number", {
                      season_number: season.seasonNumber,
                    })}
              </Text>
              <Text
                style={{
                  fontSize: 13,
                  color: SheetColors.secondaryText,
                }}
              >
                {t("seerr.number_episodes", {
                  count: season.episodeCount,
                  episode_number: season.episodeCount,
                })}
              </Text>
            </View>
            <SeerrStatusIcon
              onPress={() => requestSeason(canRequest, season.seasonNumber)}
              className={canRequest ? "bg-gray-700/40" : undefined}
              mediaStatus={season.status}
              showRequestIcon={canRequest}
            />
          </View>
        );
        return open ? (
          <OpenSeason header={header} onClose={toggle}>
            <SeasonEpisodes
              details={details}
              seasonNumber={season.seasonNumber}
            />
          </OpenSeason>
        ) : (
          <SeasonToggle open={false} onPress={toggle}>
            {header}
          </SeasonToggle>
        );
      }}
    />
  );
};

export default SeerrSeasons;
