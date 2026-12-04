import { useQuery } from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams, useSegments } from "expo-router";
import type React from "react";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ScrollView,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Loader } from "@/components/Loader";
import { SEERR_BACKDROP_SIZE } from "@/constants/Seerr";
import { TV_DETAIL_HEADER_MIN_HEIGHT_RATIO } from "@/constants/TVDetailLayout";
import { seerrTabGroupOrHome } from "@/features/seerr/navigation";
import { hasPermission, Permission } from "@/features/seerr/permissions";
import type { SeerrDetailRouteParams } from "@/features/seerr/seriesRequest";
import { TVSeerrSeasons } from "@/features/seerr/tv/TVSeerrSeasons";
import type { MediaRequest, TvDetails } from "@/features/seerr/types";
import { MediaRequestStatus, MediaType } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrAutoRequest } from "@/features/seerr/useSeerrAutoRequest";
import { useSeerrRequestOffer } from "@/features/seerr/useSeerrRequestOffer";
import useRouter from "@/hooks/useAppRouter";
import { useTVIssueModal } from "@/hooks/useTVIssueModal";
import { TVSeerrActions } from "./TVSeerrActions";
import { TVSeerrBackdrop } from "./TVSeerrBackdrop";
import { TVSeerrCastRow, TVSeerrGuideLine } from "./TVSeerrCastRow";
import { TVSeerrPendingRequest } from "./TVSeerrPendingRequest";
import { TVSeerrPoster, TVSeerrSummary } from "./TVSeerrSummary";
import { useModalCloseFocusEpoch } from "./useModalCloseFocusEpoch";
import { useTVSeerrRequestActions } from "./useTVSeerrRequestActions";

export const TVSeerrPage: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const params = useLocalSearchParams();
  const { t } = useTranslation();
  const router = useRouter();
  const segments = useSegments();
  const from = seerrTabGroupOrHome(segments as string[]);

  const {
    mediaTitle: titleParam,
    releaseYear: yearParam,
    posterSrc,
    mediaType,
    autoRequest,
    ...result
  } = params as unknown as SeerrDetailRouteParams;

  const seerr = useSeerr();
  const { seerrApi, seerrUser, getTitle, getYear } = seerr;
  const { showIssueModal } = useTVIssueModal();

  // TVFocusGuideView destinations; state, so setting one re-renders the guides
  const [playButtonRef, setPlayButtonRef] = useState<ViewInstance | null>(null);
  const [firstCastCardRef, setFirstCastCardRef] = useState<ViewInstance | null>(
    null,
  );
  const [firstSeasonCardRef, setFirstSeasonCardRef] =
    useState<ViewInstance | null>(null);

  const {
    data: details,
    isError,
    isFetching,
    isFetchedAfterMount,
    isLoading,
    refetch,
  } = useQuery({
    enabled: !!seerrApi && !!result && !!result.id,
    queryKey: ["seerr", "detail", mediaType, result.id],
    staleTime: 0,
    refetchOnMount: true,
    queryFn: async () => {
      return mediaType === MediaType.MOVIE
        ? seerrApi?.movieDetails(result.id!)
        : seerrApi?.tvDetails(result.id!);
    },
  });

  // The title and year come with the route from search, not from Discover's
  // rows: Seerr's details give them either way.
  const mediaTitle = getTitle(details) || titleParam;
  const releaseYear = getYear(details) || yearParam;

  // Request, or Seerr's Request more, by the phone's own rule.
  const {
    hasAdvancedRequestPermission,
    requestMore,
    offersRequest,
    isSettingsLoading,
  } = useSeerrRequestOffer(details, mediaType);

  const canManageRequests = useMemo(() => {
    if (!seerrUser) return false;
    return hasPermission(Permission.MANAGE_REQUESTS, seerrUser.permissions);
  }, [seerrUser]);

  const pendingRequest = useMemo(() => {
    return details?.mediaInfo?.requests?.find(
      (r: MediaRequest) => r.status === MediaRequestStatus.PENDING,
    );
  }, [details]);

  const cast = useMemo(() => {
    return details?.credits?.cast?.slice(0, 10) ?? [];
  }, [details]);

  const backdropUrl = useMemo(() => {
    const path = details?.backdropPath || result.backdropPath;
    return path ? seerrApi?.imageProxy(path, SEERR_BACKDROP_SIZE) : null;
  }, [details, result.backdropPath, seerrApi]);

  const posterUrl = useMemo(() => {
    if (posterSrc) return posterSrc;
    const path = details?.posterPath;
    return path ? seerrApi?.imageProxy(path, "w342") : null;
  }, [posterSrc, details, seerrApi]);

  const {
    handleApproveRequest,
    handleDeclineRequest,
    handleRequest,
    handleOpenSeasonSelectModal,
    handleRequestSeason,
  } = useTVSeerrRequestActions({
    seerr,
    id: result.id,
    mediaType,
    details,
    mediaTitle,
    hasAdvancedRequestPermission,
    pendingRequest,
    refetch,
  });

  const isFocused = useIsFocused();
  useSeerrAutoRequest({
    enabled: autoRequest === "true" && mediaType === MediaType.TV,
    isFocused,
    isFetchedAfterMount,
    // offersRequest reads the specials off until the public settings answer.
    isFetching: isFetching || isSettingsLoading,
    isError,
    offersRequest,
    refetch,
    onOpen: handleOpenSeasonSelectModal,
  });

  const focusEpoch = useModalCloseFocusEpoch(isFocused);

  const handlePlay = useCallback(() => {
    const jellyfinMediaId = details?.mediaInfo?.jellyfinMediaId;
    if (!jellyfinMediaId) return;
    router.push({
      pathname:
        mediaType === MediaType.MOVIE
          ? `/(auth)/(tabs)/${from}/items/page`
          : `/(auth)/(tabs)/${from}/series/[id]`,
      params: { id: jellyfinMediaId },
    });
  }, [details, mediaType, router, from]);

  const handleCastPress = useCallback(
    (personId: number) => {
      router.push(`/(auth)/(tabs)/${from}/seerr/person/${personId}` as any);
    },
    [router, from],
  );

  const hasJellyfinMedia = !!details?.mediaInfo?.jellyfinMediaId;
  const requestedByName =
    pendingRequest?.requestedBy?.displayName ||
    pendingRequest?.requestedBy?.username ||
    pendingRequest?.requestedBy?.jellyfinUsername ||
    t("seerr.unknown_user");

  if (isLoading || isFetching) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#000",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Loader />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <TVSeerrBackdrop backdropUrl={backdropUrl} />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingTop: insets.top + 140,
          paddingBottom: insets.bottom + 60,
          paddingHorizontal: insets.left + 80,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            flexDirection: "row",
            minHeight: windowHeight * TV_DETAIL_HEADER_MIN_HEIGHT_RATIO,
          }}
        >
          <TVSeerrPoster posterUrl={posterUrl} windowWidth={windowWidth} />

          <View style={{ flex: 1, justifyContent: "center" }}>
            <TVSeerrSummary
              details={details}
              mediaTitle={mediaTitle}
              releaseYear={releaseYear}
              overview={details?.overview || result.overview}
              windowWidth={windowWidth}
            />

            {/* Keyed by focusEpoch so a closed modal can remount the row and
                let preferred focus land natively. */}
            <TVSeerrActions
              key={focusEpoch}
              mediaType={mediaType}
              hasJellyfinMedia={hasJellyfinMedia}
              offersRequest={offersRequest}
              requestMore={requestMore}
              issueMediaId={details?.mediaInfo?.id}
              onPlay={handlePlay}
              onRequest={handleRequest}
              onOpenSeasonSelect={handleOpenSeasonSelectModal}
              onReportIssue={(mediaId) =>
                showIssueModal({ title: mediaTitle, mediaId })
              }
              setPlayButtonRef={setPlayButtonRef}
            />

            {canManageRequests && pendingRequest && (
              <TVSeerrPendingRequest
                requestedByName={requestedByName}
                onApprove={handleApproveRequest}
                onDecline={handleDeclineRequest}
              />
            )}
          </View>
        </View>

        {/* Between the buttons and the seasons, stacked like the cast's: down
            from the buttons to the first season, up from the seasons to the
            buttons. The seasons start under the poster, left of the buttons,
            where tvOS looks for nothing going down. */}
        {mediaType === MediaType.TV && firstSeasonCardRef && (
          <TVSeerrGuideLine destination={firstSeasonCardRef} />
        )}
        {mediaType === MediaType.TV && firstSeasonCardRef && playButtonRef && (
          <TVSeerrGuideLine destination={playButtonRef} />
        )}

        {/* Seasons, as the phone lists them */}
        {mediaType === MediaType.TV && details && (
          <TVSeerrSeasons
            details={details as TvDetails}
            offersRequest={offersRequest}
            onRequestSeason={handleRequestSeason}
            firstCardRef={setFirstSeasonCardRef}
          />
        )}

        {cast.length > 0 && seerrApi && (
          <TVSeerrCastRow
            cast={cast}
            seerrApi={seerrApi}
            firstSeasonCardRef={firstSeasonCardRef}
            firstCastCardRef={firstCastCardRef}
            playButtonRef={playButtonRef}
            setFirstCastCardRef={setFirstCastCardRef}
            onCastPress={handleCastPress}
          />
        )}
      </ScrollView>
    </View>
  );
};
