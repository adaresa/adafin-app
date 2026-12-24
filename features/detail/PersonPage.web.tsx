import { useInfiniteQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/design/components/EmptyState";
import {
  GRID_POSTER_WIDTH,
  WebGrid,
  WebGridSkeleton,
} from "@/features/home/WebGrid";
import { usePageTitle } from "@/features/shell/usePageTitle";
import { apiAtom } from "@/utils/atoms/api";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { fromJellyfin } from "@/utils/media/fromJellyfin";
import { ClampedText } from "./ClampedText";
import { DetailLoadFailed } from "./DetailLoadFailed";
import css from "./PersonPage.module.css";
import { Portrait } from "./Portrait";
import { useDetailHeader } from "./useDetailHeader";
import { PERSON_TITLES_PAGE_SIZE, usePerson } from "./usePerson";

const FACE_WIDTH = 220;

/** Everything in the library the person is in. */
function PersonTitles({
  personId,
  fetchTitles,
}: {
  personId: string;
  fetchTitles: ReturnType<typeof usePerson>["fetchTitles"];
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const titles = useInfiniteQuery({
    queryKey: ["actor", "titles", personId],
    queryFn: fetchTitles,
    initialPageParam: 0,
    getNextPageParam: (last, all) =>
      last.length < PERSON_TITLES_PAGE_SIZE
        ? undefined
        : all.length * PERSON_TITLES_PAGE_SIZE,
    enabled: Boolean(api),
  });

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = titles;
  const cards = (titles.data?.pages.flat() ?? []).flatMap((item) => {
    const card = fromJellyfin(item, {
      api,
      t,
      caption: item.ProductionYear ? String(item.ProductionYear) : undefined,
      posterWidth: GRID_POSTER_WIDTH,
    });
    return card ? [card] : [];
  });

  if (cards.length === 0 && titles.isSuccess) return null;

  return (
    <section>
      <h2 className={css.title}>{t("item_card.appeared_in")}</h2>
      {cards.length > 0 ? (
        <WebGrid
          cards={cards}
          failed={titles.isFetchNextPageError}
          onEnd={
            hasNextPage
              ? () => {
                  if (!isFetchingNextPage) void fetchNextPage();
                }
              : undefined
          }
        />
      ) : titles.isError ? (
        <EmptyState
          title={t("common.something_went_wrong")}
          action={{
            label: t("home.retry"),
            onPress: () => void titles.refetch(),
          }}
        />
      ) : (
        <WebGridSkeleton />
      )}
    </section>
  );
}

/** A person in a browser: who they are, then everything in the library they are in. */
export function PersonPage({ personId }: { personId: string }) {
  const { i18n } = useTranslation();
  const api = useAtomValue(apiAtom);
  const { person, isLoading, refetch, fetchTitles } = usePerson(personId);
  useDetailHeader(null);
  usePageTitle(person?.Name);

  if (!person) {
    return isLoading ? (
      <div className={css.page} />
    ) : (
      <DetailLoadFailed onRetry={() => void refetch()} />
    );
  }

  const born = person.PremiereDate
    ? new Date(person.PremiereDate).toLocaleDateString(i18n.language, {
        dateStyle: "long",
        timeZone: "UTC",
      })
    : undefined;
  const facts = [born, person.ProductionLocations?.[0]].filter(Boolean);
  return (
    <div className={css.page}>
      <header className={css.header}>
        <Portrait
          classes={css.face}
          name={person.Name}
          uri={getItemImageUrl(api, person, "primary", { width: FACE_WIDTH })}
        />
        <div className={css.words}>
          <h1 className={css.name}>{person.Name}</h1>
          {facts.length > 0 ? (
            <p className={css.facts}>{facts.join("  ·  ")}</p>
          ) : null}
          {person.Overview ? (
            <div className={css.biography}>
              <ClampedText text={person.Overview.trim()} lines={4} />
            </div>
          ) : null}
        </div>
      </header>
      <PersonTitles personId={personId} fetchTitles={fetchTitles} />
    </div>
  );
}
