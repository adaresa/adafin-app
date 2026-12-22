import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import type { BottomSheetModalMethods } from "@gorhom/bottom-sheet/lib/typescript/types";
import { useQuery } from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams, useSegments } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedRef,
  useScrollViewOffset,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ParallaxScrollContext } from "@/components/ParallaxPage";
import { SEERR_BACKDROP_SIZE } from "@/constants/Seerr";
import { tide } from "@/design/colors";
import { aspect, layout } from "@/design/space";
import {
  type DetailAction,
  DetailActions,
} from "@/features/detail/DetailActions";
import { DetailHero } from "@/features/detail/DetailHero";
import { DetailLoadFailed } from "@/features/detail/DetailLoadFailed";
import { DetailOverview } from "@/features/detail/DetailOverview";
import { DetailPage } from "@/features/detail/DetailPage";
import { DetailPrimary } from "@/features/detail/DetailPrimary";
import SeerrSeasons from "@/features/detail/SeerrSeasons";
import { useDetailHeader } from "@/features/detail/useDetailHeader";
import { CancelRequest } from "@/features/search/CancelRequest";
import {
  cancellableRequests,
  endedRequestState,
  titleRequestState,
} from "@/features/search/requestStatus";
import { StatusPill } from "@/features/search/StatusPill";
import Cast from "@/features/seerr/Cast";
import DetailFacts from "@/features/seerr/DetailFacts";
import { ANIME_KEYWORD_ID } from "@/features/seerr/data";
import { seerrTabGroupOrHome } from "@/features/seerr/navigation";
import { PendingRequest } from "@/features/seerr/PendingRequest";
import { hasPermission, Permission } from "@/features/seerr/permissions";
import { ReportIssueSheet } from "@/features/seerr/ReportIssueSheet";
import RequestModal from "@/features/seerr/RequestModal";
import { SeerrScores } from "@/features/seerr/SeerrScores";
import type { SeerrDetailRouteParams } from "@/features/seerr/seriesRequest";
import {
  type MediaRequest,
  type MediaRequestBody,
  MediaRequestStatus,
  MediaType,
  type MovieDetails,
  type TvDetails,
} from "@/features/seerr/types";
import { useAwaitTitleAction } from "@/features/seerr/useAwaitTitleAction";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrAutoRequest } from "@/features/seerr/useSeerrAutoRequest";
import { useSeerrRequestOffer } from "@/features/seerr/useSeerrRequestOffer";
import useRouter from "@/hooks/useAppRouter";
import { useDismissKeyboardOnLeave } from "@/hooks/useDismissKeyboardOnLeave";
import { mediaLabel } from "@/utils/media/format";

const POSTER_SIZE = "w342";
const GENRES_SHOWN = 3;

/** A film or show in Seerr: what it is, where its request stands, and asking for it. */
export function SeerrTitleScreen() {
  useDismissKeyboardOnLeave();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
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
  } = useLocalSearchParams() as unknown as SeerrDetailRouteParams;
  const isTv = mediaType === MediaType.TV;
  // The route hands over text; a request's refresh finds this page's answer by number.
  const tmdbId = Number(result.id);
  const {
    seerrApi,
    seerrUser,
    requestMedia,
    refreshAfterRequest,
    getTitle,
    getYear,
  } = useSeerr();

  const [requestBody, setRequestBody] = useState<MediaRequestBody>();
  const requestSheet = useRef<BottomSheetModalMethods>(null);
  const issueSheet = useRef<BottomSheetModal>(null);

  const {
    data: details,
    isError,
    isFetching,
    isFetchedAfterMount,
    isLoading,
    refetch,
  } = useQuery({
    enabled: !!seerrApi && !!tmdbId,
    queryKey: ["seerr", "detail", mediaType, tmdbId],
    staleTime: 0,
    refetchOnMount: true,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
    retryOnMount: true,
    refetchInterval: 0,
    queryFn: async () =>
      mediaType === MediaType.MOVIE
        ? seerrApi?.movieDetails(tmdbId)
        : seerrApi?.tvDetails(tmdbId),
  });

  // Route params can be blank when the entry point never had them.
  const title = getTitle(details) || titleParam || "";
  const year = getYear(details) || yearParam;
  const { onScroll, onTitleLayout } = useDetailHeader(title, null);

  const {
    hasAdvancedRequestPermission,
    requestMore,
    offersRequest,
    isSettingsLoading,
  } = useSeerrRequestOffer(details, mediaType);

  const media = details?.mediaInfo;
  // Read here, not in the press handler, to keep the check the button is drawn behind.
  const jellyfinMediaId = media?.jellyfinMediaId;
  const ended = endedRequestState(media, seerrUser?.id);
  const state = ended ?? titleRequestState(media);
  const canManageRequests =
    !!seerrUser &&
    hasPermission(Permission.MANAGE_REQUESTS, seerrUser.permissions);
  const pendingRequest = media?.requests?.find(
    (r: MediaRequest) => r.status === MediaRequestStatus.PENDING,
  );
  const cancellable = cancellableRequests(media, seerrUser?.id);

  const openRequestSheet = useCallback((body: MediaRequestBody) => {
    setRequestBody(body);
    requestSheet.current?.present?.();
  }, []);

  const request = useCallback(() => {
    const body: MediaRequestBody = {
      mediaId: tmdbId,
      mediaType: mediaType!,
      // TMDB sends null without a TVDB id; the schema takes a number or nothing.
      tvdbId: details?.externalIds?.tvdbId ?? undefined,
    };
    if (hasAdvancedRequestPermission || isTv) openRequestSheet(body);
    else requestMedia(title, body, refetch);
  }, [
    details,
    tmdbId,
    requestMedia,
    hasAdvancedRequestPermission,
    title,
    refetch,
    mediaType,
    isTv,
    openRequestSheet,
  ]);

  const isFocused = useIsFocused();
  useSeerrAutoRequest({
    enabled: autoRequest === "true" && isTv,
    isFocused,
    isFetchedAfterMount,
    // offersRequest reads the specials off until the public settings answer.
    isFetching: isFetching || isSettingsLoading,
    isError,
    offersRequest,
    refetch,
    onOpen: request,
  });

  const isAnime =
    isTv && !!details?.keywords.some((k) => k.id === ANIME_KEYWORD_ID);
  const trailer = details?.relatedVideos?.find(
    (video) => video.type === "Trailer",
  )?.url;
  const awaitTitle = useAwaitTitleAction({
    details,
    mediaType,
    seerrUserId: seerrUser?.id,
  });

  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const originRef = useAnimatedRef<Animated.View>();
  const offset = useScrollViewOffset(scrollRef);
  // An open season's header follows the scroll.
  const scroll = useMemo(
    () => ({ offset, view: scrollRef, origin: originRef }),
    [offset, scrollRef, originRef],
  );

  if (isError && !details) {
    return <DetailLoadFailed onRetry={() => void refetch()} />;
  }

  const requestLabel = requestMore
    ? t("seerr.request_more")
    : ended
      ? t("adafin.search.request_again")
      : t("seerr.request_button");
  // While the answer is read again the buttons stay, but a press waits for it.
  const pressRequest = isFetching ? undefined : request;
  const play = () =>
    router.push({
      pathname: isTv
        ? `/(auth)/(tabs)/${from}/series/[id]`
        : `/(auth)/(tabs)/${from}/items/page`,
      params: { id: jellyfinMediaId! },
    });

  const actions: DetailAction[] = [];
  if (jellyfinMediaId && offersRequest) {
    actions.push({
      key: "request",
      label: requestLabel,
      icon: "add",
      onPress: pressRequest,
    });
  }
  if (awaitTitle) actions.push(awaitTitle);
  if (trailer) {
    actions.push({
      key: "trailer",
      label: t("seerr.trailer"),
      icon: "trailer",
      onPress: () => {
        Linking.openURL(trailer).catch((error) =>
          console.error("Failed to open trailer link:", error),
        );
      },
    });
  }
  if (jellyfinMediaId) {
    actions.push({
      key: "issue",
      label: t("seerr.report_issue_button"),
      icon: "issue",
      onPress: () => issueSheet.current?.present(),
    });
  }

  const backdropPath = result.backdropPath || details?.backdropPath;
  const poster =
    posterSrc || seerrApi?.imageProxy(details?.posterPath, POSTER_SIZE);

  return (
    <DetailPage>
      <Animated.ScrollView
        ref={scrollRef}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior='never'
        contentContainerStyle={{
          paddingBottom: insets.bottom + 100,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
      >
        <Animated.View ref={originRef} collapsable={false} />
        <ParallaxScrollContext.Provider value={scroll}>
          <DetailHero
            backdrop={{
              uri: backdropPath
                ? seerrApi?.imageProxy(backdropPath, SEERR_BACKDROP_SIZE)
                : undefined,
              aspect: aspect.landscape,
              fit: "fill",
            }}
            poster={{
              uri: poster || undefined,
              aspect: aspect.poster,
              fit: "fill",
            }}
            kind={isTv ? "show" : "movie"}
            eyebrow={[mediaLabel(t, isTv ? "show" : "movie"), year]
              .filter(Boolean)
              .join(" · ")}
            title={title}
            meta={factsLine(t, details, isTv)}
            onTitleLayout={onTitleLayout}
          />
          {details && state !== "none" ? (
            <View style={styles.status}>
              <StatusPill state={state} align='start' />
            </View>
          ) : null}
          {isLoading ? (
            <View style={styles.loading} />
          ) : jellyfinMediaId ? (
            <DetailPrimary
              label={t("common.play")}
              icon='play'
              onPress={play}
            />
          ) : offersRequest ? (
            <DetailPrimary
              label={requestLabel}
              icon='add'
              onPress={pressRequest}
            />
          ) : null}
          {canManageRequests && pendingRequest ? (
            <PendingRequest
              request={pendingRequest}
              onAnswered={() =>
                refreshAfterRequest({ mediaType, mediaId: tmdbId })
              }
            />
          ) : null}
          {cancellable.length > 0 ? (
            <View style={styles.cancel}>
              <CancelRequest
                title={title}
                mediaType={mediaType}
                tmdbId={tmdbId}
                requests={cancellable}
              />
            </View>
          ) : null}
          <DetailActions actions={actions} />
          <DetailOverview text={details?.overview || result.overview} />
          {details ? (
            <SeerrScores details={details} mediaType={mediaType} />
          ) : null}
          {isTv ? (
            <SeerrSeasons
              // Only before the first answer: a refetch keeps the open seasons.
              isLoading={isLoading}
              details={details as TvDetails}
              refetch={refetch}
              hasAdvancedRequest={hasAdvancedRequestPermission}
              offersRequest={offersRequest}
              onAdvancedRequest={openRequestSheet}
            />
          ) : null}
          <Cast details={details} />
          <DetailFacts details={details} />
        </ParallaxScrollContext.Provider>
      </Animated.ScrollView>
      <RequestModal
        ref={requestSheet}
        requestBody={requestBody}
        title={title}
        id={tmdbId}
        type={mediaType}
        isAnime={isAnime}
        details={isTv ? (details as TvDetails) : undefined}
        advanced={hasAdvancedRequestPermission}
        onRequested={() => {
          setRequestBody(undefined);
          requestSheet.current?.close();
          void refetch();
        }}
        onDismiss={() => setRequestBody(undefined)}
      />
      <ReportIssueSheet
        sheetRef={issueSheet}
        title={title}
        mediaId={media?.id}
      />
    </DetailPage>
  );
}

const factsLine = (
  t: ReturnType<typeof useTranslation>["t"],
  details: MovieDetails | TvDetails | undefined,
  isTv: boolean,
): string[] => {
  if (!details) return [];
  const seasons = (details as TvDetails).numberOfSeasons;
  const minutes = (details as MovieDetails).runtime;
  const length = isTv
    ? seasons && t("adafin.search.season_count", { count: seasons })
    : minutes && t("adafin.search.runtime", { minutes });
  const genres = (details.genres ?? [])
    .slice(0, GENRES_SHOWN)
    .map((genre) => genre.name)
    .filter(Boolean)
    .join(", ");
  return [length, genres].filter((fact): fact is string => Boolean(fact));
};

const styles = StyleSheet.create({
  status: {
    alignItems: "flex-start",
    paddingHorizontal: layout.screenMargin,
    paddingTop: 16,
  },
  // As tall as the button to come, so the page doesn't jump when it does.
  loading: {
    height: 50,
    marginTop: 20,
    marginHorizontal: layout.screenMargin,
    borderRadius: 25,
    backgroundColor: tide.surface,
  },
  cancel: { paddingHorizontal: layout.screenMargin, paddingTop: 12 },
});
