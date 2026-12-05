// Search's manhwa request sections: Add manhwa under Read's results, the
// browse shelves and the user's own requests on the start page.
import type { TFunction } from "i18next";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Platform,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { MANHWA_REQUESTS_MIN_QUERY } from "@/constants/Manhwa";
import { MY_REQUESTS_PREVIEW } from "@/constants/Search";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideText } from "@/design/components/TideText";
import { aspect, layout } from "@/design/space";
import { HomeRow, HomeRowSkeleton } from "@/features/home/HomeRow";
import { ResultRow, ResultSeparator } from "@/features/search/ResultRow";
import { RequestSlot, StatusPill } from "@/features/search/StatusPill";
import type { CardModel } from "@/utils/media/cardModel";
import { mediaLabel, spoken } from "@/utils/media/format";
import type {
  BrowseMode,
  Listing,
  ManhwaRequest,
  RequestableTitle,
  SourceState,
} from "./api";
import type { ManhwaRequestTarget } from "./ManhwaRequestSheet";
import {
  searchable,
  useCover,
  useManhwaBrowse,
  useManhwaCatalog,
  useManhwaRequests,
  useManhwaSearch,
  useStanding,
} from "./queries";
import {
  myRequests,
  PILL_TONE,
  requestProblem,
  type TitleStanding,
} from "./state";

const BROWSE_MODES: BrowseMode[] = ["popular", "latest", "new"];

type Cover = ReturnType<ReturnType<typeof useCover>>;

const statusLabel = (t: TFunction, standing: TitleStanding) =>
  standing.state === "none"
    ? undefined
    : t(`adafin.manhwa_requests.status.${standing.state}`);

const detailOf = (title: RequestableTitle) =>
  [title.author, title.genres.slice(0, 2).join(", ")]
    .filter(Boolean)
    .join(" · ");

export const requestCard = (
  t: TFunction,
  title: RequestableTitle,
  standing: TitleStanding,
  cover: Cover,
): CardModel => {
  const label = mediaLabel(t, "manhwa");
  const status = statusLabel(t, standing);
  const image = { ...cover, fit: "fill" as const };
  return {
    id: `request:${title.id}`,
    kind: "manhwa",
    mediaKind: "manhwa",
    mediaLabel: label,
    title: title.title,
    subtitle: status ?? (title.author || label),
    poster: { ...image, aspect: aspect.poster },
    wide: { ...image, aspect: aspect.landscape },
    badges: { newCount: 0, downloaded: false, finished: false },
    accessibilityLabel: spoken(title.title, label, status),
  };
};

/** Source results for the search text, each with Request or its standing. */
export function ManhwaAddSection({
  query,
  first,
  onOpen,
}: {
  query: string;
  first: boolean;
  onOpen: (target: ManhwaRequestTarget) => void;
}) {
  const { t } = useTranslation();
  const { on, connecting } = useManhwaRequests();
  const long = searchable(query);
  const search = useManhwaSearch(query, true);
  const standingOf = useStanding();
  const cover = useCover();
  const listing = on && long ? search.data : undefined;
  const items = listing?.items ?? [];
  const searching =
    listing?.loading ||
    search.isPlaceholderData ||
    (search.isPending && search.isFetching);
  // Each poll appends what the sources that answered since found; the rest
  // show as still searching below them.
  const sources =
    listing?.loading && !search.isPlaceholderData && !search.stalled
      ? listing.sources
      : [];
  const stillSearching = sources.some((state) => state === "loading");
  const message = !on
    ? connecting
      ? t("adafin.manhwa_requests.searching")
      : t("adafin.manhwa_requests.search_problem.unavailable")
    : !long
      ? t("adafin.manhwa_requests.min_query", {
          min: MANHWA_REQUESTS_MIN_QUERY,
        })
      : search.isError
        ? t(
            `adafin.manhwa_requests.search_problem.${requestProblem(search.error)}`,
          )
        : search.stalled || (listing?.unavailable && items.length === 0)
          ? t("adafin.manhwa_requests.search_problem.unavailable")
          : stillSearching
            ? undefined
            : searching
              ? t("adafin.manhwa_requests.searching")
              : items.length === 0
                ? t("adafin.manhwa_requests.no_results", { query })
                : undefined;

  return (
    <View>
      <SectionHeader
        title={t("adafin.manhwa_requests.add_title")}
        caption={t("adafin.manhwa_requests.add_caption")}
        first={first}
      />
      {items.map((title, index) => {
        const standing = standingOf(title);
        const status = statusLabel(t, standing);
        return (
          <View key={title.id}>
            {index > 0 ? <ResultSeparator /> : null}
            <ResultRow
              title={title.title}
              detail={detailOf(title)}
              icon='manhwa'
              image={{ ...cover(title.id), aspect: aspect.poster, fit: "fill" }}
              onPress={() => onOpen(title)}
              trailing={
                <RequestSlot requested={standing.state !== "none"}>
                  {standing.state === "none" ? (
                    <Button
                      variant='soft'
                      icon='add'
                      label={t("adafin.search.request")}
                      onPress={() => onOpen(title)}
                      accessibilityLabel={t("adafin.search.request_title", {
                        title: title.title,
                      })}
                    />
                  ) : (
                    <StatusPill
                      state={PILL_TONE[standing.state]}
                      label={status}
                    />
                  )}
                </RequestSlot>
              }
              accessibilityLabel={spoken(title.title, detailOf(title), status)}
            />
          </View>
        );
      })}
      {message ? (
        <TideText variant='secondary' color='text2' style={styles.note}>
          {message}
        </TideText>
      ) : null}
      {message === undefined && stillSearching ? (
        <SourceProgress states={sources} />
      ) : null}
    </View>
  );
}

const DOT_ORDER: SourceState[] = ["done", "loading", "failed"];

/**
 * One mark per source, answered first, then still searching, then failed, so
 * a mark changes only from one kind to the next: a filled dot, a ring, a dash.
 * Never their names. Read out as it changes.
 */
function SourceProgress({ states }: { states: SourceState[] }) {
  const { t } = useTranslation();
  const count = (kind: SourceState) =>
    states.filter((state) => state === kind).length;
  const failed = count("failed");
  const text = t("adafin.manhwa_requests.still_searching", {
    count: count("loading"),
  });
  const label = failed
    ? `${text} ${t("adafin.manhwa_requests.sources_failed", { count: failed })}`
    : text;
  useAnnounced(label);
  const marks = DOT_ORDER.flatMap((kind) =>
    Array.from({ length: count(kind) }, () => kind),
  );
  return (
    <View
      style={styles.progress}
      accessible
      accessibilityLabel={label}
      accessibilityLiveRegion='polite'
    >
      <ActivityIndicator size='small' color={tide.text3} />
      <TideText variant='secondary' color='text2' style={styles.progressText}>
        {text}
      </TideText>
      <View style={styles.dots}>
        {marks.map((state, index) => (
          <View
            // Marks keep their place: they only ever turn from one kind to the next.
            key={index}
            testID={`source-${state}`}
            style={DOT_STYLE[state]}
          />
        ))}
      </View>
    </View>
  );
}

/**
 * iOS has no live regions: VoiceOver hears a changed label, at most every few
 * seconds while sources keep answering.
 */
const useAnnounced = (label: string) => {
  const last = useRef(0);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const now = Date.now();
    if (now - last.current < SOURCE_ANNOUNCE_MS) return;
    last.current = now;
    AccessibilityInfo.announceForAccessibility(label);
  }, [label]);
};

function BrowseShelf({
  mode,
  first,
  onOpen,
}: {
  mode: BrowseMode;
  first: boolean;
  onOpen: (target: ManhwaRequestTarget) => void;
}) {
  const { t } = useTranslation();
  const browse = useManhwaBrowse(mode, true);
  const standingOf = useStanding();
  const cover = useCover();
  const listing: Listing | undefined = browse.data;
  const items = listing?.items ?? [];
  if (items.length === 0) {
    // A shelf still loading keeps its place; one with nothing to show, or
    // whose fetch failed or ran too long, leaves.
    const loading =
      !browse.isError &&
      !browse.stalled &&
      ((browse.isPending && browse.isFetching) || listing?.loading);
    return loading ? <HomeRowSkeleton shape='poster' /> : null;
  }
  const byId = new Map(items.map((title) => [`request:${title.id}`, title]));
  return (
    <HomeRow
      title={t(`adafin.manhwa_requests.browse.${mode}`)}
      cards={items.map((title) =>
        requestCard(t, title, standingOf(title), cover(title.id)),
      )}
      shape='poster'
      first={first}
      onPress={(card) => {
        const title = byId.get(card.id);
        if (title) onOpen(title);
      }}
    />
  );
}

/**
 * Search's start page: the user's own manhwa requests, then (with `shelves`)
 * the server's popular, recently updated and new series to request from.
 * Nothing until the session is ready.
 */
export function ManhwaStartSections({
  first,
  shelves,
  onOpen,
}: {
  first: boolean;
  shelves: boolean;
  onOpen: (target: ManhwaRequestTarget) => void;
}) {
  const { on } = useManhwaRequests();
  const catalog = useManhwaCatalog();
  if (!on) return null;
  const mine = myRequests(catalog.data).slice(0, MY_REQUESTS_PREVIEW);
  return (
    <>
      <ManhwaRequestsSection mine={mine} first={first} onOpen={onOpen} />
      {shelves
        ? BROWSE_MODES.map((mode, index) => (
            <BrowseShelf
              key={mode}
              mode={mode}
              first={first && mine.length === 0 && index === 0}
              onOpen={onOpen}
            />
          ))
        : null}
    </>
  );
}

/** The user's own manhwa requests, newest first. */
function ManhwaRequestsSection({
  mine,
  first,
  onOpen,
}: {
  mine: ManhwaRequest[];
  first: boolean;
  onOpen: (target: ManhwaRequestTarget) => void;
}) {
  const { t } = useTranslation();
  const standingOf = useStanding();
  const cover = useCover();
  if (mine.length === 0) return null;
  return (
    <View>
      <SectionHeader
        title={t("adafin.manhwa_requests.your_requests")}
        first={first}
      />
      {mine.map((request, index) => {
        const standing = standingOf({ ...request, tracked: false });
        const status = statusLabel(t, standing);
        return (
          <View key={request.id}>
            {index > 0 ? <ResultSeparator /> : null}
            <ResultRow
              title={request.title}
              detail={mediaLabel(t, "manhwa")}
              icon='manhwa'
              image={{
                ...cover(request.id),
                aspect: aspect.poster,
                fit: "fill",
              }}
              onPress={() => onOpen(request)}
              trailing={
                standing.state === "none" ? undefined : (
                  <StatusPill
                    state={PILL_TONE[standing.state]}
                    label={status}
                  />
                )
              }
              accessibilityLabel={spoken(request.title, status)}
            />
          </View>
        );
      })}
    </View>
  );
}

const DOT_SIZE = 6;
/** The least time between two VoiceOver readings of the search's progress. */
const SOURCE_ANNOUNCE_MS = 3_000;

const styles = StyleSheet.create({
  note: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 10,
  },
  progress: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 10,
  },
  progressText: { flexShrink: 1 },
  dots: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginLeft: "auto",
  },
  done: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    backgroundColor: tide.accentText,
  },
  loading: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    borderWidth: 1,
    borderColor: tide.text3,
  },
  failed: {
    width: DOT_SIZE,
    height: 2,
    borderRadius: 1,
    backgroundColor: tide.text3,
  },
});

const DOT_STYLE: Record<SourceState, ViewStyle> = {
  done: styles.done,
  loading: styles.loading,
  failed: styles.failed,
};
