import type { TFunction } from "i18next";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, View } from "react-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { CardImage } from "@/design/components/CardImage";
import { PressableScale } from "@/design/components/PressableScale";
import { StateTransition } from "@/design/components/StateTransition";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { useTideHaptic } from "@/design/haptics";
import { PRESS_SCALE_SMALL, popFrom } from "@/design/motion";
import { aspect, elevation, hairline, radii, sizes } from "@/design/space";
import { hasPermission, Permission } from "@/features/seerr/permissions";
import { seasonQuotaText } from "@/features/seerr/quota";
import {
  type RequestOutcome,
  sendSeerrRequest,
} from "@/features/seerr/requestFlow";
import type { SeasonBadge } from "@/features/seerr/seasons";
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
import {
  cancellable,
  type RequestState,
  sheetAction,
  titleRequestState,
} from "./requestStatus";
import {
  STATUS_PILL_HEIGHT as EYEBROW_HEIGHT,
  StatusPill,
  statusColor,
} from "./StatusPill";
import { useSeerrDetails } from "./useSearchData";

const SHEET_POSTER_WIDTH = 132;
const CLOSE_SIZE = 30;
const OVERVIEW_LINES = 6;

export interface RequestTarget {
  mediaType: MediaType;
  id: number;
  title: string;
  posterPath?: string | null;
  year?: string;
  overview?: string;
  // The page the sheet was opened from: not offered "Open in library" again.
  libraryId?: string;
}

export interface RequestSheetProps {
  target: RequestTarget;
  onClose: () => void;
  onOpenInLibrary: (jellyfinId: string, mediaType: MediaType) => void;
  onMoreDetails: (target: RequestTarget, backdropPath?: string) => void;
}

const SEASON_STATE: Partial<Record<SeasonBadge, RequestState>> = {
  available: "available",
  partially_available: "partial",
  requested: "approved",
  pending: "requested",
};

export function RequestSheet({
  target,
  onClose,
  onOpenInLibrary,
  onMoreDetails,
}: RequestSheetProps) {
  const { t } = useTranslation();
  const { seerrApi, seerrUser, refreshAfterRequest } = useSeerr();
  const startHaptic = useTideHaptic("start");
  const doneHaptic = useTideHaptic("done");
  const details = useSeerrDetails(target.mediaType, target.id);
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
  const pending = justSent ? [] : cancellable(media, seerrUser?.id);
  const [cancelling, setCancelling] = useState(false);
  const [cancelFailed, setCancelFailed] = useState(false);
  const state = titleRequestState(media);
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

  const cancel = async () => {
    if (!seerrApi) return;
    setCancelling(true);
    setCancelFailed(false);
    setOutcome(undefined);
    try {
      for (const request of pending) await seerrApi.deleteRequest(request.id);
      doneHaptic();
    } catch {
      setCancelFailed(true);
    }
    // Even after a failure: some may be gone, or approved meanwhile.
    await refreshAfterRequest({
      mediaType: target.mediaType,
      mediaId: target.id,
    }).catch(() => {});
    setCancelling(false);
  };
  const confirmCancel = () =>
    Alert.alert(
      t("adafin.search.cancel_request_title"),
      t("adafin.search.cancel_request_message", { title: target.title }),
      [
        { text: t("adafin.search.cancel_request_keep"), style: "cancel" },
        {
          text: t("adafin.search.cancel_request"),
          style: "destructive",
          onPress: () => void cancel(),
        },
      ],
    );

  // A library show's "Request more" has no TMDB poster until Seerr answers.
  const posterPath = target.posterPath ?? details.data?.posterPath;
  const poster = posterPath
    ? seerrApi?.imageProxy(posterPath, SEERR_POSTER_SIZE)
    : undefined;
  const meta = metaLine(t, target, details.data);
  const overview = details.data?.overview || target.overview;
  const showSeasons =
    isTv && !justSent && (action === "request" || action === "requestMore");
  const quota =
    showSeasons && seasons.limited
      ? seasonQuotaText(t, {
          remaining: seasons.remaining,
          limit: seasons.tvQuota?.limit,
          days: seasons.tvQuota?.days,
          overLimit: seasons.overLimit
            ? seasons.unrequested.length
            : seasons.overQuota
              ? seasons.selected.length
              : undefined,
        })
      : undefined;

  const requestLabel = isTv ? seasons.label : t("adafin.search.request");
  const blocked = sending || !details.data || (isTv && seasons.blocked);

  return (
    <SheetScrollView contentContainerStyle={styles.content}>
      <View style={styles.closeRow}>
        <PressableScale
          onPress={onClose}
          hitSlop={8}
          scale={PRESS_SCALE_SMALL}
          accessibilityRole='button'
          accessibilityLabel={t("adafin.design.close")}
          style={styles.close}
        >
          <TideIcon name='close' size={14} color={tide.text2} />
        </PressableScale>
      </View>

      <View style={styles.identity}>
        <View style={[styles.poster, elevation.overlap]}>
          <CardImage
            image={{ uri: poster, aspect: aspect.poster, fit: "fill" }}
            placeholder={target.title}
          />
        </View>
        {/* Until Seerr answers, the state is not known: nothing to move from. */}
        {!details.data && !details.isError && !justSent ? (
          <View style={styles.eyebrowSlot} />
        ) : (
          <StateTransition
            stateKey={state === "none" && !justSent ? "none" : "status"}
            resize
            popFrom={popFrom.label}
            // Read out only for the request just sent from here.
            announce={
              justSent ? t(`adafin.search.status.${shownState}`) : undefined
            }
            style={styles.eyebrowSlot}
          >
            {state === "none" && !justSent ? (
              <View style={styles.eyebrow}>
                <TideIcon
                  name={isTv ? "show" : "movie"}
                  size={sizes.inlineIcon}
                  color={tide.text3}
                />
                <TideText variant='eyebrow' color='text3'>
                  {t("adafin.search.not_in_library")}
                </TideText>
              </View>
            ) : (
              <View style={styles.eyebrow}>
                <StatusPill
                  state={shownState}
                  align='center'
                  announce={justSent}
                />
              </View>
            )}
          </StateTransition>
        )}
        <TideText
          variant='detailTitle'
          style={styles.title}
          accessibilityRole='header'
        >
          {details.data ? titleOf(details.data) || target.title : target.title}
        </TideText>
        {meta ? (
          <TideText variant='secondary' color='text2' style={styles.center}>
            {meta}
          </TideText>
        ) : null}
        {overview ? (
          <TideText
            variant='bodySmall'
            color='textBody'
            numberOfLines={OVERVIEW_LINES}
            style={styles.overview}
          >
            {overview}
          </TideText>
        ) : null}
      </View>

      {details.isError && !details.data ? (
        <View style={styles.notice}>
          <TideText variant='secondary' color='danger' style={styles.center}>
            {t("adafin.search.sheet_load_failed")}
          </TideText>
          <Button
            variant='secondary'
            label={t("adafin.search.retry")}
            onPress={() => details.refetch()}
            style={styles.centerSelf}
          />
        </View>
      ) : null}

      {showSeasons && tv ? (
        <View style={styles.seasons}>
          <View style={styles.seasonsHeader}>
            <TideText variant='eyebrow' color='text3'>
              {t("adafin.search.seasons")}
            </TideText>
            {seasons.partial && seasons.unrequested.length > 1 ? (
              <PressableScale
                onPress={seasons.toggleAll}
                disabled={!seasons.canToggleAll}
                hitSlop={10}
                scale={PRESS_SCALE_SMALL}
                accessibilityRole='button'
              >
                <TideText
                  variant='secondary'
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
            <TideText variant='caption' color='text2' style={styles.note}>
              {t("seerr.whole_series_only")}
            </TideText>
          ) : null}
          <View style={styles.seasonList}>
            {seasons.rows.map((row, index) => {
              const choosable = seasons.partial && !row.locked;
              const on = row.locked
                ? false
                : seasons.partial
                  ? seasons.selected.includes(row.seasonNumber)
                  : seasons.unrequested.includes(row.seasonNumber);
              const label =
                row.seasonNumber === 0
                  ? t("seerr.specials")
                  : t("seerr.season_number", {
                      season_number: row.seasonNumber,
                    });
              const episodes = t("seerr.number_episodes", {
                count: row.episodeCount,
              });
              const rowState = row.badge ? SEASON_STATE[row.badge] : undefined;
              const disabled =
                !choosable ||
                (!on && !seasons.roomForOneMore && seasons.limited);
              return (
                <View key={row.seasonNumber}>
                  {index > 0 ? <View style={styles.separator} /> : null}
                  <PressableScale
                    onPress={() => seasons.toggle(row.seasonNumber)}
                    disabled={disabled}
                    highlight={tide.surface2}
                    style={styles.seasonRow}
                    accessibilityRole={choosable ? "checkbox" : "text"}
                    accessibilityState={{ checked: on, disabled }}
                    accessibilityLabel={`${label}, ${episodes}`}
                  >
                    <View style={styles.seasonText}>
                      <TideText variant='rowTitle'>{label}</TideText>
                      <TideText variant='caption' color='text2' tabular>
                        {episodes}
                      </TideText>
                    </View>
                    {row.locked && rowState ? (
                      <StatusPill state={rowState} />
                    ) : (
                      <Check on={on} dim={disabled && !on} />
                    )}
                  </PressableScale>
                </View>
              );
            })}
          </View>
          {quota ? (
            <TideText
              variant='caption'
              color={
                seasons.overLimit || seasons.overQuota ? "danger" : "text2"
              }
              style={styles.note}
            >
              {[quota.status, quota.period].filter(Boolean).join(" · ")}
              {quota.required ? `\n${quota.required}` : ""}
            </TideText>
          ) : null}
        </View>
      ) : null}

      <View style={styles.actions}>
        {action === "request" || action === "requestMore" ? (
          <>
            <Button
              label={
                sending
                  ? t("adafin.search.requesting")
                  : action === "requestMore" && !isTv
                    ? t("seerr.request_more")
                    : requestLabel
              }
              icon='add'
              onPress={send}
              disabled={blocked}
            />
            {approvedAutomatically ? (
              <TideText variant='caption' color='text3' style={styles.hint}>
                {t("seerr.request_approved_automatically")}
              </TideText>
            ) : (
              <TideText variant='caption' color='text3' style={styles.hint}>
                {t("adafin.search.request_hint")}
              </TideText>
            )}
          </>
        ) : action === "open" && jellyfinId ? (
          <Button
            label={t("adafin.search.open_in_library")}
            icon='play'
            onPress={() => onOpenInLibrary(jellyfinId, target.mediaType)}
          />
        ) : details.data || justSent ? (
          <>
            {shownState !== "none" ? (
              <Button
                variant='quiet'
                icon='check'
                label={t(`adafin.search.status.${shownState}`)}
              />
            ) : null}
            <View style={styles.statusLine}>
              {shownState !== "none" ? (
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: statusColor(shownState) },
                  ]}
                />
              ) : null}
              <TideText variant='secondary' color='text2' style={styles.center}>
                {shownState === "none"
                  ? t("adafin.search.cannot_request")
                  : t(`adafin.search.status_line.${shownState}`)}
              </TideText>
            </View>
          </>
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

        {cancelFailed ? (
          <TideText
            variant='secondary'
            color='danger'
            style={styles.center}
            accessibilityLiveRegion='polite'
          >
            {t("adafin.search.cancel_request_failed")}
          </TideText>
        ) : null}

        <View style={styles.links}>
          {pending.length > 0 ? (
            <PressableScale
              onPress={confirmCancel}
              disabled={cancelling}
              hitSlop={8}
              scale={PRESS_SCALE_SMALL}
              accessibilityRole='button'
            >
              <TideText
                variant='secondary'
                color={cancelling ? "text3" : "danger"}
              >
                {t("adafin.search.cancel_request")}
              </TideText>
            </PressableScale>
          ) : null}
          {jellyfinId && action !== "open" ? (
            <PressableScale
              onPress={() => onOpenInLibrary(jellyfinId, target.mediaType)}
              hitSlop={8}
              scale={PRESS_SCALE_SMALL}
              accessibilityRole='button'
            >
              <TideText variant='secondary' color='accentText'>
                {t("adafin.search.open_in_library")}
              </TideText>
            </PressableScale>
          ) : null}
          <PressableScale
            onPress={() =>
              onMoreDetails(target, details.data?.backdropPath ?? undefined)
            }
            hitSlop={8}
            scale={PRESS_SCALE_SMALL}
            accessibilityRole='button'
          >
            <TideText variant='secondary' color='accentText'>
              {t("adafin.search.more_details")}
            </TideText>
          </PressableScale>
        </View>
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

function Check({ on, dim }: { on: boolean; dim: boolean }) {
  return (
    <StateTransition stateKey={on ? "on" : "off"} popFrom={popFrom.glyph}>
      <View
        style={[
          styles.check,
          on ? styles.checkOn : styles.checkOff,
          dim && styles.dim,
        ]}
      >
        {on ? <TideIcon name='check' size={13} color={tide.onAccent} /> : null}
      </View>
    </StateTransition>
  );
}

const CHECK_SIZE = 24;

const styles = StyleSheet.create({
  content: { paddingTop: 0 },
  closeRow: { alignItems: "flex-end" },
  close: {
    width: CLOSE_SIZE,
    height: CLOSE_SIZE,
    borderRadius: CLOSE_SIZE / 2,
    backgroundColor: tide.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  identity: { alignItems: "center", paddingHorizontal: 8 },
  poster: {
    width: SHEET_POSTER_WIDTH,
    borderRadius: radii.image,
  },
  // As tall as the pill, so neither state nor the wait for one moves the title.
  eyebrowSlot: {
    marginTop: 20,
    minHeight: EYEBROW_HEIGHT,
    justifyContent: "center",
    borderRadius: radii.capsule,
  },
  eyebrow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  title: { marginTop: 9, textAlign: "center" },
  center: { textAlign: "center" },
  centerSelf: { alignSelf: "center" },
  overview: { marginTop: 14, textAlign: "center" },
  notice: { marginTop: 20, gap: 12 },
  seasons: { marginTop: 24 },
  seasonsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  note: { marginBottom: 8, marginTop: 4 },
  seasonList: {
    backgroundColor: tide.surface,
    borderRadius: radii.group,
    overflow: "hidden",
  },
  seasonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: sizes.minTarget + 8,
  },
  seasonText: { flex: 1, gap: 1 },
  separator: {
    height: hairline.width,
    backgroundColor: hairline.color,
    marginLeft: 14,
  },
  check: {
    width: CHECK_SIZE,
    height: CHECK_SIZE,
    borderRadius: CHECK_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: { backgroundColor: tide.accent },
  checkOff: { borderWidth: 1.5, borderColor: tide.outline },
  dim: { opacity: 0.4 },
  actions: { marginTop: 28, gap: 12 },
  hint: { textAlign: "center" },
  statusLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  links: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 24,
    marginTop: 6,
  },
});
