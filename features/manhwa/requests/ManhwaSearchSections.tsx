// The manhwa to request on Search's start page: the browse shelves and genres.
import type { TFunction } from "i18next";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { aspect } from "@/design/space";
import { HomeRowSkeleton } from "@/features/home/HomeRow";
import { GenreShelf, GenreShelfSkeleton } from "@/features/search/GenreShelf";
import { RequestShelf } from "@/features/search/RequestShelf";
import { searchManhwaBrowseHref } from "@/features/search/routes";
import useRouter from "@/hooks/useAppRouter";
import type { CardModel } from "@/utils/media/cardModel";
import { mediaLabel, spoken } from "@/utils/media/format";
import {
  BROWSE_MODES,
  type BrowseMode,
  type Listing,
  type RequestableTitle,
} from "./api";
import type { ManhwaRequestTarget } from "./ManhwaRequestSheet";
import {
  useCover,
  useManhwaBrowse,
  useManhwaGenres,
  useManhwaRequests,
  useStanding,
} from "./queries";
import { PILL_TONE, type TitleStanding } from "./state";

type Cover = ReturnType<ReturnType<typeof useCover>>;

export const statusLabel = (t: TFunction, standing: TitleStanding) =>
  standing.state === "none"
    ? undefined
    : t(`adafin.manhwa_requests.status.${standing.state}`);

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
    request: {
      state: standing.state === "none" ? "none" : PILL_TONE[standing.state],
      label: status,
      detail: title.author || label,
    },
    accessibilityLabel: spoken(title.title, label, status),
  };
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
    <RequestShelf
      title={t(`adafin.manhwa_requests.browse.${mode}`)}
      cards={items.map((title) =>
        requestCard(t, title, standingOf(title), cover(title.id)),
      )}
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
