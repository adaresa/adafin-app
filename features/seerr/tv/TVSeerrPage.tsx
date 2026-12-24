import { useQuery } from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TVMessage } from "@/components/tv/TVMessage";
import { TVPill } from "@/components/tv/TVPill";
import { SEERR_BACKDROP_SIZE } from "@/constants/Seerr";
import {
  TVDetailPage,
  TVDetailSkeleton,
} from "@/features/detail/tv/TVDetailPage";
import {
  endedRequestState,
  titleRequestState,
} from "@/features/search/requestStatus";
import { seerrTabGroupOrHome } from "@/features/seerr/navigation";
import type { SeerrDetailRouteParams } from "@/features/seerr/seriesRequest";
import { seerrFacts } from "@/features/seerr/titleFacts";
import { TVSeerrSeasons } from "@/features/seerr/tv/TVSeerrSeasons";
import { MediaType, type TvDetails } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrAutoRequest } from "@/features/seerr/useSeerrAutoRequest";
import { useSeerrRequestOffer } from "@/features/seerr/useSeerrRequestOffer";
import useRouter from "@/hooks/useAppRouter";
import { useTabGroup } from "@/hooks/useTabGroup";
import { mediaLabel } from "@/utils/media/format";
import { TVRequestStatus } from "./TVRequestStatus";
import { TVSeerrCastRow } from "./TVSeerrCastRow";
import { useModalCloseFocusEpoch } from "./useModalCloseFocusEpoch";
import { useTVSeerrMore } from "./useTVSeerrMore";
import { useTVSeerrRequestActions } from "./useTVSeerrRequestActions";

const CAST_SHOWN = 20;

/** A film or show in Seerr on the TV: what it is, where its request stands, and asking for it. */
export function TVSeerrPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const from = seerrTabGroupOrHome(useTabGroup());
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

  const seerr = useSeerr();
  const { seerrApi, seerrUser, getTitle, getYear } = seerr;

  const {
    data: details,
    isError,
    isFetching,
    isFetchedAfterMount,
    refetch,
  } = useQuery({
    enabled: !!seerrApi && !!tmdbId,
    queryKey: ["seerr", "detail", mediaType, tmdbId],
    staleTime: 0,
    refetchOnMount: true,
    queryFn: async () =>
      mediaType === MediaType.MOVIE
        ? seerrApi?.movieDetails(tmdbId)
        : seerrApi?.tvDetails(tmdbId),
  });

  // Only search passes them in the route; the details always have them.
  const title = getTitle(details) || titleParam || "";
  const year = getYear(details) || yearParam;

  const {
    hasAdvancedRequestPermission,
    requestMore,
    offersRequest,
    isSettingsLoading,
  } = useSeerrRequestOffer(details, mediaType);

  const { request, requestSeason } = useTVSeerrRequestActions({
    seerr,
    tmdbId,
    mediaType,
    details,
    title,
    hasAdvancedRequestPermission,
    refetch,
  });
  const openMore = useTVSeerrMore({
    seerr,
    tmdbId,
    mediaType,
    details,
    title,
  });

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
  const focusEpoch = useModalCloseFocusEpoch(isFocused);

  const media = details?.mediaInfo;
  const jellyfinMediaId = media?.jellyfinMediaId;
  const ended = endedRequestState(media, seerrUser?.id);
  const state = ended ?? titleRequestState(media);
  const cast = useMemo(
    () => details?.credits?.cast?.slice(0, CAST_SHOWN) ?? [],
    [details],
  );
  const openPerson = useCallback(
    (personId: number) => {
      router.push(`/(auth)/(tabs)/${from}/seerr/person/${personId}` as any);
    },
    [router, from],
  );

  if (!details) {
    return isError ? (
      <TVMessage
        title={t("item_card.could_not_load_item")}
        message={t("adafin.detail.load_failed_message")}
        action={{
          label: t("home.retry"),
          icon: "restart",
          hasTVPreferredFocus: true,
          onPress: () => void refetch(),
        }}
      />
    ) : (
      <TVDetailSkeleton />
    );
  }

  const open = () =>
    router.push({
      pathname: isTv
        ? `/(auth)/(tabs)/${from}/series/[id]`
        : `/(auth)/(tabs)/${from}/items/page`,
      params: { id: jellyfinMediaId! },
    });
  const backdropPath = details.backdropPath || result.backdropPath;

  return (
    <TVDetailPage
      backdropUrl={
        backdropPath
          ? seerrApi?.imageProxy(backdropPath, SEERR_BACKDROP_SIZE)
          : undefined
      }
      posterUrl={
        posterSrc ||
        (details.posterPath
          ? seerrApi?.imageProxy(details.posterPath, "w342")
          : undefined)
      }
      eyebrow={[mediaLabel(t, isTv ? "show" : "movie"), year]
        .filter(Boolean)
        .join(" · ")}
      title={title}
      meta={seerrFacts(t, details, isTv)}
      status={state !== "none" ? <TVRequestStatus state={state} /> : undefined}
      overview={details.overview || result.overview}
      // Mounted again when a panel closes, and when what it offers changes: a
      // button that goes while it is focused leaves the remote with nothing.
      actionsKey={`${focusEpoch}:${Boolean(jellyfinMediaId)}:${offersRequest}`}
      actions={
        <>
          {jellyfinMediaId ? (
            <TVPill
              look='primary'
              icon='play'
              label={t("common.play")}
              onPress={open}
              hasTVPreferredFocus
            />
          ) : null}
          {offersRequest ? (
            <TVPill
              look={jellyfinMediaId ? "filled" : "primary"}
              icon='add'
              label={
                requestMore
                  ? t("seerr.request_more")
                  : ended
                    ? t("adafin.search.request_again")
                    : t("seerr.request_button")
              }
              // While the answer is read again the button stays, but a press waits for it.
              onPress={() => {
                if (!isFetching) request();
              }}
              hasTVPreferredFocus={!jellyfinMediaId}
            />
          ) : null}
          {openMore ? (
            <TVPill
              icon='more'
              label={t("adafin.detail.more_action")}
              onPress={openMore}
              hasTVPreferredFocus={!jellyfinMediaId && !offersRequest}
            />
          ) : null}
        </>
      }
    >
      {isTv ? (
        <TVSeerrSeasons
          details={details as TvDetails}
          offersRequest={offersRequest}
          onRequestSeason={requestSeason}
        />
      ) : null}
      {cast.length > 0 && seerrApi ? (
        <TVSeerrCastRow
          cast={cast}
          seerrApi={seerrApi}
          onCastPress={openPerson}
        />
      ) : null}
    </TVDetailPage>
  );
}
