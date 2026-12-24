import { useInfiniteQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { sizes } from "@/design/space";
import { WebCard } from "@/features/home/WebCard";
import { usePageTitle } from "@/features/shell/usePageTitle";
import { useReached } from "@/hooks/useReached";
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

/** A person in a browser: who they are, then everything in the library they are in. */
export function PersonPage({ personId }: { personId: string }) {
  const { t, i18n } = useTranslation();
  const api = useAtomValue(apiAtom);
  const { person, isLoading, refetch, fetchTitles } = usePerson(personId);
  useDetailHeader(null);
  usePageTitle(person?.Name);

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
  const more = useCallback(() => void fetchNextPage(), [fetchNextPage]);
  const end = useReached(hasNextPage && !isFetchingNextPage ? more : undefined);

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
  const cards = (titles.data?.pages.flat() ?? []).flatMap((item) => {
    const card = fromJellyfin(item, {
      api,
      t,
      caption: item.ProductionYear ? String(item.ProductionYear) : undefined,
      posterWidth: sizes.posterWidth,
    });
    return card ? [card] : [];
  });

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
      {cards.length > 0 ? (
        <section>
          <h2 className={css.title}>{t("item_card.appeared_in")}</h2>
          <div className={css.grid}>
            {cards.map((card) => (
              <WebCard key={card.id} card={card} shape='poster' fill />
            ))}
          </div>
          <div ref={end} />
        </section>
      ) : null}
    </div>
  );
}
