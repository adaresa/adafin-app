import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useIsRestoring, useQuery } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import useRouter from "@/hooks/useAppRouter";
import { usePlayMedia } from "@/hooks/usePlayMedia";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import type { CardModel } from "@/utils/media/cardModel";
import { runtime, ticksToMinutes } from "@/utils/media/format";
import { continueCard, type HomeCardContext, newCard } from "./cards";
import type { HomeEntry, JellyfinEntry } from "./feed";
import { useContinueMenu } from "./useContinueMenu";
import { homeQueryKey, useHomeFeed } from "./useHomeFeed";
import { useSharedModels } from "./useSharedModels";

const OVERVIEW_STALE_MS = 60 * 60 * 1000;
const NONE: ReadonlySet<string> = new Set();

export interface TVHeroEntry {
  card: CardModel;
  /** What OK plays; the backdrop is its. */
  item: BaseItemDto;
  eyebrow: string;
  /** "S2 · E4 · The Undertow · 18 min left". */
  meta: string;
  overview?: string;
}

const isVideo = (entry: HomeEntry): entry is JellyfinEntry =>
  entry.source === "jellyfin";

const cardsOf = (
  entries: readonly HomeEntry[],
  build: typeof continueCard,
  context: HomeCardContext,
) =>
  entries.flatMap((entry) => {
    const card = isVideo(entry) ? build(entry, context) : undefined;
    return card ? [card] : [];
  });

const heroText = (t: TFunction, item: BaseItemDto, card: CardModel) => {
  const started = (item.UserData?.PlaybackPositionTicks ?? 0) > 0;
  const length = item.RunTimeTicks
    ? runtime(t, ticksToMinutes(item.RunTimeTicks))
    : undefined;
  return {
    eyebrow: started
      ? t("adafin.home.hero_continue_watching")
      : t("adafin.media.next_up"),
    meta: [
      card.subtitle ?? item.ProductionYear,
      started ? card.progress?.left : length,
    ]
      .filter(Boolean)
      .join(" · "),
  };
};

/** The phones' Home feed on the TV: what to continue, and what is new, without the reading. */
export const useTVHomeHero = () => {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;
  const router = useRouter();
  const playMedia = usePlayMedia();
  const { feed, loading: feedLoading, incomplete } = useHomeFeed();
  // At a cold start the kept answers are on their way and nothing is asked yet,
  // which would pass for an empty hero.
  const restoring = useIsRestoring();
  const loading = feedLoading || restoring;

  const context = useMemo<HomeCardContext>(
    () => ({
      t,
      api,
      manhwa: {},
      downloadedItems: NONE,
      downloadedBooks: NONE,
      downloadedSeries: NONE,
    }),
    [t, api],
  );

  const videos = useMemo(() => feed.continue.filter(isVideo), [feed.continue]);
  const ids = videos.flatMap(({ play, item }) => (play ?? item).Id ?? []);
  // The feed leaves the texts out; the rows don't wait for them.
  const overviews = useQuery({
    queryKey: homeQueryKey("overviews", api?.basePath, userId, ids.join(",")),
    enabled: Boolean(api && userId) && ids.length > 0,
    staleTime: OVERVIEW_STALE_MS,
    placeholderData: (previous) => previous,
    queryFn: async () => {
      const { data } = await getLibraryApi(api!).getItems({
        userId,
        ids,
        fields: ["Overview"],
        enableImages: false,
        enableUserData: false,
        enableTotalRecordCount: false,
      });
      return Object.fromEntries(
        (data.Items ?? []).map(({ Id, Overview }) => [Id, Overview]),
      ) as Record<string, string | null | undefined>;
    },
  }).data;

  const hero = useSharedModels(
    useMemo(
      () =>
        videos.flatMap((entry): TVHeroEntry[] => {
          const card = continueCard(entry, context);
          if (!card) return [];
          const item = entry.play ?? entry.item;
          return [
            {
              card,
              item,
              ...heroText(t, item, card),
              overview: overviews?.[item.Id ?? ""] ?? undefined,
            },
          ];
        }),
      [videos, context, overviews, t],
    ),
  );
  const newForYou = useSharedModels(
    useMemo(
      () => cardsOf(feed.newForYou, newCard, context),
      [feed.newForYou, context],
    ),
  );

  // Read at the press, so the cards' handlers outlive a refetch.
  const byKey = useRef(new Map<string, JellyfinEntry>());
  useEffect(() => {
    byKey.current = new Map(videos.map((entry) => [entry.key, entry]));
  }, [videos]);

  // These hooks return new functions on some renders.
  const latestPlay = useRef(playMedia);
  latestPlay.current = playMedia;

  const play = useCallback((card: CardModel) => {
    const entry = byKey.current.get(card.id);
    const item = entry?.play ?? entry?.item;
    if (!item?.Id) return;
    void latestPlay.current({ itemId: item.Id, offline: false }, { item });
  }, []);

  const open = useCallback(
    (card: CardModel) => {
      if (card.route) router.push(card.route);
    },
    [router],
  );

  const continueMenu = useContinueMenu({ open: router.push, row: "continue" });
  const openMenu = useCallback(
    (card: CardModel) => {
      const entry = byKey.current.get(card.id);
      if (entry) continueMenu(entry, card.title);
    },
    [continueMenu],
  );

  return { hero, newForYou, loading, incomplete, play, open, openMenu };
};
