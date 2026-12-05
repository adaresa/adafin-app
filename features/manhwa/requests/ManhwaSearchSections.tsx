// Search's manhwa request sections: Add manhwa under Read's results, the
// browse shelves and the user's own requests on the start page.
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { MY_REQUESTS_PREVIEW } from "@/constants/Search";
import { Button } from "@/design/components/Button";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideText } from "@/design/components/TideText";
import { aspect, layout } from "@/design/space";
import { HomeRow, HomeRowSkeleton } from "@/features/home/HomeRow";
import { ResultRow, ResultSeparator } from "@/features/search/ResultRow";
import { StatusPill } from "@/features/search/StatusPill";
import type { CardModel } from "@/utils/media/cardModel";
import { mediaLabel, spoken } from "@/utils/media/format";
import type { BrowseMode, Listing, RequestableTitle } from "./api";
import type { ManhwaRequestTarget } from "./ManhwaRequestSheet";
import {
  useCover,
  useManhwaBrowse,
  useManhwaCatalog,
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
  const search = useManhwaSearch(query, true);
  const standingOf = useStanding();
  const cover = useCover();
  const listing = search.data;
  const items = listing?.items ?? [];
  const message = search.isError
    ? t(`adafin.manhwa_requests.search_problem.${requestProblem(search.error)}`)
    : listing?.unavailable && items.length === 0
      ? t("adafin.manhwa_requests.search_problem.unavailable")
      : listing?.loading || search.isPending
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
                standing.state === "none" ? (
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
                )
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
    </View>
  );
}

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
    // A shelf still loading keeps its place; one with nothing to show leaves.
    return browse.isPending || listing?.loading ? (
      <HomeRowSkeleton shape='poster' />
    ) : null;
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

/** The server's popular, recently updated and new series, to request from. */
export function ManhwaBrowseShelves({
  first,
  onOpen,
}: {
  first: boolean;
  onOpen: (target: ManhwaRequestTarget) => void;
}) {
  return (
    <>
      {BROWSE_MODES.map((mode, index) => (
        <BrowseShelf
          key={mode}
          mode={mode}
          first={first && index === 0}
          onOpen={onOpen}
        />
      ))}
    </>
  );
}

/** The user's own manhwa requests, newest first. */
export function ManhwaRequestsSection({
  first,
  onOpen,
}: {
  first: boolean;
  onOpen: (target: ManhwaRequestTarget) => void;
}) {
  const { t } = useTranslation();
  const catalog = useManhwaCatalog();
  const standingOf = useStanding();
  const cover = useCover();
  const mine = myRequests(catalog.data).slice(0, MY_REQUESTS_PREVIEW);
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

const styles = StyleSheet.create({
  note: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 10,
  },
});
