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
import { Platform, StyleSheet, View } from "react-native";
import Animated, {
  measure,
  scrollTo,
  useAnimatedRef,
  useAnimatedStyle,
  useDerivedValue,
} from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";
import { ParallaxScrollContext } from "@/components/ParallaxPage";
import {
  SEERR_SEASON_BAND_FADE,
  SEERR_SEASON_FADE_HEIGHT,
  SEERR_SEASON_HEADER_HEIGHT,
} from "@/constants/Seerr";
import { tide, withAlpha } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { PressableScale } from "@/design/components/PressableScale";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { hairline, layout, radii, sizes } from "@/design/space";
import { SeerrEpisodeRow } from "@/features/detail/SeerrEpisodeRow";
import type { RequestState } from "@/features/search/requestStatus";
import { StatusPill } from "@/features/search/StatusPill";
import { formatSeerrDate, seerrLocaleTag } from "@/features/seerr/dates";
import {
  seasonsWithStatus,
  unrequestedSeasons,
} from "@/features/seerr/seasons";
import type {
  MediaRequestBody,
  MovieDetails,
  TvDetails,
} from "@/features/seerr/types";
import { MediaStatus, MediaType } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrPublicSettings } from "@/features/seerr/useSeerrPublicSettings";
import { stickyHeaderOffset } from "@/utils/stickyHeader";

// The header of an open season while it is not pinned: one object, so the
// style is not sent again on every frame of the scroll.
const AT_REST = { transform: [{ translateY: 0 }] };
const BAND_HIDDEN = { opacity: 0 };

const SEASON_STATE: Partial<Record<MediaStatus, RequestState>> = {
  [MediaStatus.PENDING]: "requested",
  [MediaStatus.PROCESSING]: "approved",
  [MediaStatus.PARTIALLY_AVAILABLE]: "partial",
  [MediaStatus.AVAILABLE]: "available",
  [MediaStatus.BLOCKLISTED]: "blocked",
};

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

  if (isLoading) {
    return (
      <View style={styles.episodes}>
        {[0, 1, 2].map((slot) => (
          <View key={slot} style={styles.episodeSkeleton} />
        ))}
      </View>
    );
  }

  const tag = seerrLocaleTag(locale, region);

  return (
    <View style={styles.episodes}>
      {(seasonWithEpisodes?.episodes ?? []).map((episode, index) => (
        <View key={episode.id}>
          {index > 0 ? <View style={styles.separator} /> : null}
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
  label: string;
}> = ({ open, onPress, label, children }) => (
  <PressableScale
    onPress={onPress}
    style={styles.toggle}
    accessibilityRole='button'
    accessibilityLabel={label}
    accessibilityState={{ expanded: open }}
  >
    {children}
  </PressableScale>
);

// An open season. Its header follows the scroll under the navigation bar down to
// the last episode; closing it there brings the season's top back under the bar.
const OpenSeason: React.FC<{
  header: React.ReactNode;
  /** Beside the header, over it: a button of its own. */
  accessory: React.ReactNode;
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ header, accessory, label, onClose, children }) => {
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
              backgroundColor: tide.bg,
            },
            bandStyle,
          ]}
        />
        <SeasonToggle open label={label} onPress={close}>
          {header}
        </SeasonToggle>
        {accessory}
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
            colors={[tide.bg, withAlpha(tide.bg, 0)]}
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

  // Asking for more seasons is the page's own button, as on Seerr's site.
  if (isLoading) {
    return (
      <View>
        <SectionHeader title={t("item_card.seasons")} />
        <View style={styles.list}>
          {[0, 1, 2].map((slot) => (
            <View key={slot} style={styles.skeleton} />
          ))}
        </View>
      </View>
    );
  }
  if (!details) return null;

  const shown = orderBy(
    // The specials only when the server shows them, and only with episodes.
    seasons.filter(
      (s) => s.seasonNumber !== 0 || (specials && s.episodeCount !== 0),
    ),
    "seasonNumber",
    "desc",
  );
  if (shown.length === 0) return null;

  return (
    <View>
      <SectionHeader title={t("item_card.seasons")} />
      <View style={styles.list}>
        {shown.map((season) => {
          const open = !!seasonStates[season.seasonNumber];
          // A season at a time only where the server takes it; never without request
          // rights or on a blocklisted series.
          const canRequest =
            offersRequest &&
            partial &&
            unrequested.includes(season.seasonNumber);
          const state = SEASON_STATE[season.status];
          const name =
            season.seasonNumber === 0
              ? t("seerr.specials")
              : t("seerr.season_number", {
                  season_number: season.seasonNumber,
                });
          const episodes = t("seerr.number_episodes", {
            count: season.episodeCount,
          });
          const toggle = () =>
            setSeasonStates((previous) => ({
              ...previous,
              [season.seasonNumber]: !previous[season.seasonNumber],
            }));
          const header = (
            <View style={styles.header}>
              <TideIcon
                name={open ? "chevronDown" : "chevronRight"}
                size={15}
                color={tide.text3}
              />
              <View style={styles.names}>
                <TideText variant='rowTitle' numberOfLines={1}>
                  {name}
                </TideText>
                <TideText
                  variant='caption'
                  color='text2'
                  numberOfLines={1}
                  tabular
                >
                  {episodes}
                </TideText>
              </View>
            </View>
          );
          const label = [
            name,
            episodes,
            state && t(`adafin.search.status.${state}`),
          ]
            .filter(Boolean)
            .join(", ");
          // Over the header's end, so asking for a season never opens it.
          const accessory =
            canRequest || state ? (
              <View style={styles.accessory} pointerEvents='box-none'>
                {canRequest ? (
                  <Button
                    variant='soft'
                    label={t("seerr.request_button")}
                    accessibilityLabel={t("adafin.search.request_title", {
                      title: name,
                    })}
                    onPress={() =>
                      void requestSeason(canRequest, season.seasonNumber)
                    }
                    style={styles.request}
                  />
                ) : state ? (
                  <View pointerEvents='none'>
                    <StatusPill state={state} />
                  </View>
                ) : null}
              </View>
            ) : null;
          return (
            <View key={season.seasonNumber}>
              {open ? (
                <OpenSeason
                  header={header}
                  accessory={accessory}
                  label={label}
                  onClose={toggle}
                >
                  <SeasonEpisodes
                    details={details}
                    seasonNumber={season.seasonNumber}
                  />
                </OpenSeason>
              ) : (
                <View>
                  <SeasonToggle open={false} label={label} onPress={toggle}>
                    {header}
                  </SeasonToggle>
                  {accessory}
                </View>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  // A browser's window is too wide for a name at one end and its button at the other.
  list: { gap: 8, maxWidth: Platform.OS === "web" ? 1000 : undefined },
  toggle: { marginHorizontal: layout.screenMargin },
  header: {
    height: SEERR_SEASON_HEADER_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 14,
    // Clear of what lies over its end.
    paddingRight: 120,
    borderRadius: radii.group,
    // Opaque, so the episodes it passes over do not show through.
    backgroundColor: tide.surface,
  },
  names: { flex: 1, minWidth: 0, gap: 1 },
  accessory: {
    position: "absolute",
    right: layout.screenMargin + 10,
    top: 0,
    height: SEERR_SEASON_HEADER_HEIGHT,
    justifyContent: "center",
  },
  request: { minHeight: sizes.minTarget, alignSelf: "center" },
  episodes: { paddingHorizontal: layout.screenMargin },
  episodeSkeleton: {
    height: 70,
    marginTop: 12,
    borderRadius: radii.image,
    backgroundColor: tide.surface,
  },
  separator: { height: hairline.width, backgroundColor: hairline.color },
  skeleton: {
    height: SEERR_SEASON_HEADER_HEIGHT,
    marginHorizontal: layout.screenMargin,
    borderRadius: radii.group,
    backgroundColor: tide.surface,
  },
});

export default SeerrSeasons;
