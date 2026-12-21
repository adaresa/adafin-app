// Search's manhwa request sections: Add manhwa under Read's results and the
// browse shelves on the start page.
import type { TFunction } from "i18next";
import { Fragment, useEffect, useRef } from "react";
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
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideText } from "@/design/components/TideText";
import { aspect, layout } from "@/design/space";
import { HomeRow, HomeRowSkeleton } from "@/features/home/HomeRow";
import { GenreShelf, GenreShelfSkeleton } from "@/features/search/GenreShelf";
import { ResultRow, ResultSeparator } from "@/features/search/ResultRow";
import { searchManhwaBrowseHref } from "@/features/search/routes";
import { RequestSlot, StatusPill } from "@/features/search/StatusPill";
import useRouter from "@/hooks/useAppRouter";
import type { CardModel } from "@/utils/media/cardModel";
import { mediaLabel, spoken } from "@/utils/media/format";
import {
  BROWSE_MODES,
  type BrowseMode,
  type Listing,
  type RequestableTitle,
  type SourceState,
} from "./api";
import type { ManhwaRequestTarget } from "./ManhwaRequestSheet";
import {
  searchable,
  useCover,
  useManhwaBrowse,
  useManhwaGenres,
  useManhwaRequests,
  useManhwaSearch,
  useStanding,
} from "./queries";
import { PILL_TONE, requestProblem, type TitleStanding } from "./state";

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

/** Catalogue results for the search text, each with Request or its standing. */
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
  // Each poll appends what the catalogue found since; while some of it is
  // still searching, that shows below the results.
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
 * The search's progress, read out as it changes. With more than one part to
 * search, one mark each, answered first, then still searching, then failed, so
 * a mark changes only from one kind to the next: a filled dot, a ring, a dash.
 */
function SourceProgress({ states }: { states: SourceState[] }) {
  const { t } = useTranslation();
  const count = (kind: SourceState) =>
    states.filter((state) => state === kind).length;
  const failed = count("failed");
  const text = t("adafin.manhwa_requests.still_searching");
  const label = failed
    ? `${text} ${t("adafin.manhwa_requests.some_failed")}`
    : text;
  useAnnounced(label);
  // One part alone needs no marks: the text says it all.
  const marks =
    states.length > 1
      ? DOT_ORDER.flatMap((kind) =>
          Array.from({ length: count(kind) }, () => kind),
        )
      : [];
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
 * seconds while the search goes on.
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
  const router = useRouter();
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
      onSeeAll={() => router.push(searchManhwaBrowseHref(mode))}
      onPress={(card) => {
        const title = byId.get(card.id);
        if (title) onOpen(title);
      }}
    />
  );
}

/**
 * The catalogue's genres as tiles, each opening its manhwa. Nothing from a
 * server that has none to give.
 */
export function ManhwaGenreShelf() {
  const { t } = useTranslation();
  const router = useRouter();
  const { on } = useManhwaRequests();
  const answer = useManhwaGenres();
  const cover = useCover();
  const genres = answer.data?.genres ?? [];
  if (!on) return null;
  if (genres.length === 0) {
    const loading =
      !answer.isError &&
      !answer.stalled &&
      ((answer.isPending && answer.isFetching) || answer.data?.loading);
    return loading ? <GenreShelfSkeleton /> : null;
  }
  return (
    <GenreShelf
      title={t("adafin.search.manhwa_genres")}
      tiles={genres.map((genre) => ({
        key: genre.name,
        name: genre.name,
        image: genre.cover ? cover(genre.cover) : undefined,
        cover: true,
      }))}
      onOpen={(name) => router.push(searchManhwaBrowseHref("popular", name))}
    />
  );
}

/**
 * Search's start page: the server's popular, recently updated and new series
 * to request from. Nothing until the session is ready. The user's own
 * requests are in Your requests, beside Seerr's.
 */
export function ManhwaStartSections({
  first,
  onOpen,
}: {
  first: boolean;
  onOpen: (target: ManhwaRequestTarget) => void;
}) {
  const { on } = useManhwaRequests();
  if (!on) return null;
  return (
    <>
      {BROWSE_MODES.map((mode, index) => (
        <Fragment key={mode}>
          <BrowseShelf
            mode={mode}
            first={first && index === 0}
            onOpen={onOpen}
          />
          {/* Genres right under the first row, as Discover has them. */}
          {index === 0 ? <ManhwaGenreShelf /> : null}
        </Fragment>
      ))}
    </>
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
