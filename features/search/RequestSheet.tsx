import type { TFunction } from "i18next";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { useTideHaptic } from "@/design/haptics";
import { PRESS_SCALE_SMALL } from "@/design/motion";
import { aspect, sizes } from "@/design/space";
import { hasPermission, Permission } from "@/features/seerr/permissions";
import { RequestButton } from "@/features/seerr/RequestButton";
import {
  isLiveRequest,
  nextRelease,
  releaseLabel,
  requestedSeasons,
} from "@/features/seerr/release";
import { summarizeDownloads } from "@/features/seerr/requestCard";
import {
  type RequestOutcome,
  sendSeerrRequest,
} from "@/features/seerr/requestFlow";
import { SeasonPicker } from "@/features/seerr/SeasonPicker";
import { SeasonQuota } from "@/features/seerr/SeasonQuota";
import {
  type MediaRequestBody,
  MediaType,
  type MovieDetails,
  type TvDetails,
} from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrRequestOffer } from "@/features/seerr/useSeerrRequestOffer";
import { useSeerrSeasonRequest } from "@/features/seerr/useSeerrSeasonRequest";
import { mediaLabel } from "@/utils/media/format";
import { SEERR_POSTER_SIZE } from "@/utils/media/fromSeerr";
import { CancelRequest } from "./CancelRequest";
import { RequestSheetHeader } from "./RequestSheetHeader";
import { RequestStatusCard } from "./RequestStatusCard";
import { downloadLine } from "./requestProgress";
import {
  cancellableRequests,
  endedRequestState,
  followsDownload,
  type RequestState,
  sheetAction,
  titleRequestState,
} from "./requestStatus";
import { StatusPill, statusColor } from "./StatusPill";
import { useSeerrDetails } from "./useSearchData";

const OVERVIEW_LINES = 4;
/** Over a show's seasons, which are what the sheet is opened for. */
const OVERVIEW_LINES_WITH_SEASONS = 2;

export interface RequestTarget {
  mediaType: MediaType;
  id: number;
  title: string;
  posterPath?: string | null;
  year?: string;
  overview?: string;
  // The page the sheet was opened from: not offered "Open in library" again.
  libraryId?: string;
  /** The request the sheet was opened on, in Your requests. */
  requestId?: number;
}

export interface RequestSheetProps {
  target: RequestTarget;
  onClose: () => void;
  onOpenInLibrary: (jellyfinId: string, mediaType: MediaType) => void;
  onMoreDetails: (target: RequestTarget, backdropPath?: string) => void;
}

export function RequestSheet({
  target,
  onClose,
  onOpenInLibrary,
  onMoreDetails,
}: RequestSheetProps) {
  const { t, i18n } = useTranslation();
  const { seerrApi, seerrUser, seerrRegion, refreshAfterRequest } = useSeerr();
  const startHaptic = useTideHaptic("start");
  const doneHaptic = useTideHaptic("done");
  const details = useSeerrDetails(target.mediaType, target.id, {
    followDownloads: true,
  });
  const isTv = target.mediaType === MediaType.TV;
  const tv = isTv ? (details.data as TvDetails | undefined) : undefined;
  const offer = useSeerrRequestOffer(details.data, target.mediaType);
  const seasons = useSeerrSeasonRequest({
    details: tv,
    enabled: isTv && (offer.canRequest || offer.requestMore),
    quotaUserId: seerrUser?.id,
  });

  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<RequestOutcome>();
  // The details' answer a request was sent against: until a newer one
  // arrives the sheet shows "Requested", so the button cannot send twice.
  const [sentAgainst, setSentAgainst] = useState<number>();
  const justSent =
    sentAgainst !== undefined && details.dataUpdatedAt === sentAgainst;

  const media = details.data?.mediaInfo;
  const ended = endedRequestState(media, seerrUser?.id, target.requestId);
  const state = ended ?? titleRequestState(media);
  const cancellable = justSent
    ? []
    : cancellableRequests(media, seerrUser?.id, target.requestId);
  const jellyfinId =
    media?.jellyfinMediaId && media.jellyfinMediaId !== target.libraryId
      ? media.jellyfinMediaId
      : undefined;
  const action = justSent
    ? "none"
    : sheetAction({
        state,
        canRequest: offer.canRequest,
        requestMore: offer.requestMore,
        inLibrary: Boolean(jellyfinId),
      });
  const approvedAutomatically = isTv
    ? seasons.approvedAutomatically
    : approvesMovies(seerrUser?.permissions ?? 0);
  const shownState: RequestState = justSent
    ? approvedAutomatically
      ? "approved"
      : "requested"
    : state;

  const download = followsDownload(shownState)
    ? summarizeDownloads(media?.downloadStatus ?? [])
    : undefined;
  const release =
    shownState === "approved" && media?.requests?.some(isLiveRequest)
      ? nextRelease(details.data, target.mediaType, {
          region: seerrRegion,
          seasons: requestedSeasons(media.requests),
        })
      : undefined;
  // A new episode of a season under way leaves earlier ones to fetch now.
  const waitsForRelease =
    release && (release.kind === "movie" || release.episode === 1);

  const send = useCallback(() => {
    if (!seerrApi || !details.data) return;
    const body: MediaRequestBody = {
      mediaId: target.id,
      mediaType: target.mediaType,
      ...(isTv && {
        // TMDB sends null for a show without a TVDB id.
        tvdbId: tv?.externalIds?.tvdbId ?? undefined,
        seasons: seasons.seasons,
      }),
    };
    startHaptic();
    setSending(true);
    setOutcome(undefined);
    const against = details.dataUpdatedAt;
    sendSeerrRequest({
      key: JSON.stringify(body),
      send: () => seerrApi.request(body),
      refresh: () =>
        refreshAfterRequest({
          mediaType: body.mediaType,
          mediaId: body.mediaId,
        }),
      onOutcome: (result) => {
        setSending(false);
        setOutcome(result);
        if (result.kind === "requested") {
          setSentAgainst(against);
          doneHaptic();
        }
      },
    }).finally(() => setSending(false));
  }, [
    seerrApi,
    details.data,
    details.dataUpdatedAt,
    target.id,
    target.mediaType,
    isTv,
    tv,
    seasons.seasons,
    refreshAfterRequest,
    startHaptic,
    doneHaptic,
  ]);

  // A library show's "Request more" has no TMDB poster until Seerr answers.
  const posterPath = target.posterPath ?? details.data?.posterPath;
  const poster = posterPath
    ? seerrApi?.imageProxy(posterPath, SEERR_POSTER_SIZE)
    : undefined;
  const meta = metaLine(t, target, details.data);
  const overview = details.data?.overview || target.overview;
  const asks = action === "request" || action === "requestMore";
  const showSeasons = isTv && !justSent && asks;
  const requestLabel = isTv ? seasons.label : t("adafin.search.request");
  const blocked = sending || !details.data || (isTv && seasons.blocked);

  return (
    <SheetScrollView contentContainerStyle={styles.content}>
      <RequestSheetHeader
        image={{ uri: poster, aspect: aspect.poster, fit: "fill" }}
        title={
          details.data ? titleOf(details.data) || target.title : target.title
        }
        meta={meta}
        kindIcon={isTv ? "show" : "movie"}
        status={
          !details.data && !details.isError && !justSent ? undefined : state ===
              "none" && !justSent ? null : (
            <StatusPill
              state={waitsForRelease ? "none" : shownState}
              label={
                download
                  ? t("adafin.search.downloading")
                  : waitsForRelease
                    ? t("adafin.search.coming")
                    : undefined
              }
              tone={download ? "progress" : undefined}
              align='start'
              announce={justSent}
            />
          )
        }
        announce={
          justSent ? t(`adafin.search.status.${shownState}`) : undefined
        }
        onClose={onClose}
      />

      {overview ? (
        <TideText
          variant='bodySmall'
          color='textBody'
          numberOfLines={
            showSeasons ? OVERVIEW_LINES_WITH_SEASONS : OVERVIEW_LINES
          }
          style={styles.overview}
        >
          {overview}
        </TideText>
      ) : null}
      <PressableScale
        onPress={() =>
          onMoreDetails(target, details.data?.backdropPath ?? undefined)
        }
        scale={PRESS_SCALE_SMALL}
        accessibilityRole='button'
        style={styles.link}
      >
        <TideText variant='bodySmall' color='accentText'>
          {t("adafin.search.more_details")}
        </TideText>
        <TideIcon name='chevronRight' size={14} color={tide.accentText} />
      </PressableScale>

      {details.isError && !details.data ? (
        <View style={styles.notice}>
          <TideText variant='secondary' color='text2'>
            {t("adafin.search.sheet_load_failed")}
          </TideText>
          <Button
            variant='secondary'
            label={t("adafin.search.retry")}
            onPress={() => details.refetch()}
          />
        </View>
      ) : null}

      {showSeasons && tv ? (
        <View style={styles.seasons}>
          <View style={styles.seasonsHeader}>
            <TideText variant='sectionTitle' accessibilityRole='header'>
              {t("adafin.search.seasons")}
            </TideText>
            {seasons.partial && seasons.unrequested.length > 1 ? (
              <PressableScale
                onPress={seasons.toggleAll}
                disabled={!seasons.canToggleAll}
                scale={PRESS_SCALE_SMALL}
                accessibilityRole='button'
                style={styles.selectAll}
              >
                <TideText
                  variant='bodySmall'
                  color={seasons.canToggleAll ? "accentText" : "text3"}
                >
                  {seasons.selecting
                    ? t("seerr.select_all")
                    : t("seerr.clear_selection")}
                </TideText>
              </PressableScale>
            ) : null}
          </View>
          {!seasons.partial ? (
            <TideText variant='secondary' color='text2'>
              {t("seerr.whole_series_only")}
            </TideText>
          ) : null}
          <SeasonPicker
            rows={seasons.rows}
            // A whole-series server requests every season left.
            selected={seasons.partial ? seasons.selected : seasons.unrequested}
            choosable={seasons.partial}
            roomForOneMore={seasons.roomForOneMore || !seasons.limited}
            downloading={
              download
                ? media?.downloadStatus?.flatMap(({ episode }) =>
                    episode ? [episode.seasonNumber] : [],
                  )
                : undefined
            }
            onToggle={seasons.toggle}
          />
          {seasons.limited ? (
            <SeasonQuota
              remaining={seasons.remaining}
              limit={seasons.tvQuota?.limit}
              days={seasons.tvQuota?.days}
              restricted={seasons.tvQuota?.restricted}
              overLimit={
                seasons.overLimit
                  ? seasons.unrequested.length
                  : seasons.overQuota
                    ? seasons.selected.length
                    : undefined
              }
            />
          ) : null}
        </View>
      ) : null}

      <View style={styles.actions}>
        {download ? (
          <RequestStatusCard
            color={tide.accent}
            text={downloadLine(t, download)}
            progress={download.percent / 100}
          />
        ) : null}
        {asks ? (
          <RequestButton
            label={
              sending
                ? t("adafin.search.requesting")
                : action === "requestMore" && !isTv
                  ? t("seerr.request_more")
                  : ended && !isTv
                    ? t("adafin.search.request_again")
                    : requestLabel
            }
            needsSeason={isTv && !sending && seasons.needsSeason}
            disabled={blocked}
            onPress={send}
          />
        ) : action === "open" && jellyfinId ? (
          <Button
            label={t("adafin.search.open_in_library")}
            icon='play'
            onPress={() => onOpenInLibrary(jellyfinId, target.mediaType)}
          />
        ) : !download && (details.data || justSent) ? (
          <RequestStatusCard
            color={shownState === "none" ? tide.text3 : statusColor(shownState)}
            text={
              shownState === "none"
                ? t("adafin.search.cannot_request")
                : waitsForRelease
                  ? t("adafin.coming_up.fetched_then", {
                      release: releaseLabel(t, release, {
                        locale: i18n?.language,
                      }),
                    })
                  : t(`adafin.search.status_line.${shownState}`)
            }
          />
        ) : null}

        {outcome && outcome.kind !== "requested" ? (
          <TideText
            variant='secondary'
            color='danger'
            style={styles.center}
            accessibilityLiveRegion='polite'
          >
            {outcome.kind === "declined"
              ? t("seerr.toasts.you_dont_have_permission_to_request")
              : outcome.kind === "refused" && outcome.message
                ? t("adafin.search.request_refused", {
                    reason: outcome.message,
                  })
                : t("adafin.search.request_failed")}
          </TideText>
        ) : null}

        {jellyfinId && action !== "open" ? (
          <Button
            variant='quiet'
            icon='play'
            label={t("adafin.search.open_in_library")}
            onPress={() => onOpenInLibrary(jellyfinId, target.mediaType)}
          />
        ) : null}

        {cancellable.length > 0 ? (
          <CancelRequest
            title={target.title}
            mediaType={target.mediaType}
            tmdbId={target.id}
            requests={cancellable}
          />
        ) : null}

        {asks ? (
          <TideText variant='caption' color='text2' style={styles.center}>
            {ended
              ? t(`adafin.search.request_again_${ended}`)
              : approvedAutomatically
                ? t("seerr.request_approved_automatically")
                : t("adafin.search.request_hint")}
          </TideText>
        ) : null}
      </View>
    </SheetScrollView>
  );
}

const approvesMovies = (permissions: number) =>
  hasPermission(
    [
      Permission.MANAGE_REQUESTS,
      Permission.AUTO_APPROVE,
      Permission.AUTO_APPROVE_MOVIE,
    ],
    permissions,
    { type: "or" },
  );

const titleOf = (details: MovieDetails | TvDetails): string =>
  ("title" in details
    ? (details as MovieDetails).title
    : (details as TvDetails).name) ?? "";

const metaLine = (
  t: TFunction,
  target: RequestTarget,
  details: MovieDetails | TvDetails | undefined,
): string => {
  const isTv = target.mediaType === MediaType.TV;
  const parts: string[] = [mediaLabel(t, isTv ? "show" : "movie")];
  if (target.year) parts.push(target.year);
  if (isTv) {
    const count = (details as TvDetails | undefined)?.numberOfSeasons;
    if (count) parts.push(t("adafin.search.season_count", { count }));
  } else {
    const minutes = (details as MovieDetails | undefined)?.runtime;
    if (minutes) parts.push(t("adafin.search.runtime", { minutes }));
  }
  const genres = (details?.genres ?? [])
    .slice(0, 2)
    .map((genre) => genre.name)
    .filter(Boolean)
    .join(", ");
  if (genres) parts.push(genres);
  return parts.join(" · ");
};

const styles = StyleSheet.create({
  content: { paddingTop: 4 },
  center: { textAlign: "center" },
  overview: { marginTop: 18 },
  link: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 2,
    minHeight: sizes.minTarget,
    paddingRight: 12,
  },
  notice: { marginTop: 8, gap: 12 },
  seasons: { marginTop: 14, gap: 12 },
  seasonsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    minHeight: sizes.minTarget,
    marginBottom: -4,
  },
  selectAll: {
    minHeight: sizes.minTarget,
    justifyContent: "center",
    paddingLeft: 16,
  },
  actions: { marginTop: 22, gap: 12 },
});
