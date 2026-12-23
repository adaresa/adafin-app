import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { Href } from "expo-router";
import type { TFunction } from "i18next";
import type { TideIconName } from "@/design/components/TideIcon";
import { sizes } from "@/design/space";
import {
  manhwaReaderHref,
  manhwaSeriesHref,
} from "@/features/manhwa/library/navigation";
import type { CardImage, CardModel, MediaKind } from "@/utils/media/cardModel";
import {
  chapterLabel,
  chapterNumbers,
  episodePosition,
} from "@/utils/media/format";
import { fromJellyfin } from "@/utils/media/fromJellyfin";
import {
  fromManhwaResume,
  fromManhwaSeries,
  type ManhwaCardOptions,
} from "@/utils/media/fromManhwa";
import type { HeroEntry, HomeEntry, JellyfinEntry, ManhwaEntry } from "./feed";

export interface HomeCardContext {
  t: TFunction;
  api: Api | null | undefined;
  manhwa: Pick<ManhwaCardOptions, "imageHeaders" | "admit">;
  downloadedItems: ReadonlySet<string>;
  downloadedBooks: ReadonlySet<string>;
  downloadedSeries: ReadonlySet<string>;
  heroWidth?: number;
}

export type HomeAction =
  | { kind: "play"; item: BaseItemDto }
  | { kind: "open"; href: Href };

const seriesPage = (seriesId: string): Href => ({
  pathname: "/series/[id]",
  params: { id: seriesId },
});

/** The page of the title an entry belongs to: the show, not the episode. */
export const titleHref = (entry: HomeEntry): Href | undefined => {
  if (entry.source === "manhwa") return manhwaSeriesHref(entry.series.id);
  const { item } = entry;
  if (item.Type === "Episode" && item.SeriesId) {
    return seriesPage(item.SeriesId);
  }
  if (item.Type === "Series" && item.Id) return seriesPage(item.Id);
  return item.Id
    ? { pathname: "/items/page", params: { id: item.Id } }
    : undefined;
};

const manhwaOptions = (
  context: HomeCardContext,
  series: ManhwaEntry["series"],
) => ({
  t: context.t,
  ...context.manhwa,
  downloaded: context.downloadedSeries.has(series.id),
});

export const continueCard = (
  entry: HomeEntry,
  context: HomeCardContext,
): CardModel | undefined => {
  if (entry.source === "manhwa") {
    const card = fromManhwaResume(entry.series, {
      ...manhwaOptions(context, entry.series),
      downloaded: context.downloadedBooks.has(
        entry.series.resume?.bookId ?? "",
      ),
    });
    return card ? { ...card, id: entry.key } : undefined;
  }
  const card = fromJellyfin(entry.item, {
    api: context.api,
    t: context.t,
    nextUp: entry.nextUp,
    newCount: entry.newCount,
    downloaded: context.downloadedItems.has(entry.item.Id ?? ""),
    wideWidth: sizes.continueWidth,
  });
  return card ? { ...card, id: entry.key } : undefined;
};

export const newCard = (
  entry: HomeEntry,
  context: HomeCardContext,
): CardModel | undefined => {
  if (entry.source === "manhwa") {
    return {
      ...fromManhwaSeries(entry.series, manhwaOptions(context, entry.series)),
      id: entry.key,
    };
  }
  const card = fromJellyfin(entry.item, {
    api: context.api,
    t: context.t,
    newCount: entry.newCount ?? 0,
  });
  if (!card) return undefined;
  const { item } = entry;
  const subtitle =
    item.Type === "Episode"
      ? episodePosition(context.t, item.ParentIndexNumber, item.IndexNumber)
      : undefined;
  return {
    ...card,
    id: entry.key,
    title:
      item.Type === "Episode" ? (item.SeriesName ?? card.title) : card.title,
    subtitle,
    // Unplayed: no bar, whatever the episode's own state says.
    progress: undefined,
    route: titleHref(entry) ?? card.route,
  };
};

export const recentCard = (
  entry: HomeEntry,
  context: HomeCardContext,
): CardModel | undefined => {
  if (entry.source === "manhwa") {
    return {
      ...fromManhwaSeries(entry.series, manhwaOptions(context, entry.series)),
      id: entry.key,
      subtitle: undefined,
    };
  }
  const card = fromJellyfin(entry.item, {
    api: context.api,
    t: context.t,
    downloaded: context.downloadedItems.has(entry.item.Id ?? ""),
  });
  // An episode stands for its show here: the show's page, its poster.
  return card
    ? {
        ...card,
        id: entry.key,
        title:
          entry.item.Type === "Episode"
            ? (entry.item.SeriesName ?? card.title)
            : card.title,
        subtitle: undefined,
        progress: undefined,
        route: titleHref(entry) ?? card.route,
      }
    : undefined;
};

export interface HeroModel {
  key: string;
  image: CardImage;
  eyebrow: string;
  title: string;
  kind: MediaKind;
  meta: string;
  action: { label: string; icon: TideIconName; run: HomeAction };
  open?: Href;
  entry: HomeEntry;
  /** Its Continue entry, for the menu a Continue card has. */
  continuing?: HomeEntry;
}

const unitWhere = (t: TFunction, item: BaseItemDto) =>
  item.Type === "Episode"
    ? episodePosition(t, item.ParentIndexNumber, item.IndexNumber)
    : undefined;

const startedPlaying = (item: BaseItemDto) =>
  (item.UserData?.PlaybackPositionTicks ?? 0) > 0;

const videoHero = (
  hero: HeroEntry,
  entry: JellyfinEntry,
  context: HomeCardContext,
): HeroModel | undefined => {
  const { t } = context;
  const card = fromJellyfin(entry.item, {
    api: context.api,
    t,
    posterWidth: context.heroWidth,
    nextUp: entry.nextUp,
  });
  if (!card) return undefined;
  const title =
    entry.item.Type === "Episode"
      ? (entry.item.SeriesName ?? card.title)
      : card.title;
  const count = entry.newCount ?? 0;
  const eyebrow =
    hero.reason === "new"
      ? count > 1
        ? t("adafin.home.hero_new_episodes", { count })
        : t("adafin.home.hero_new_episode")
      : t("adafin.home.hero_continue_watching");
  const newest = entry.item.Type === "Episode" ? entry.item : undefined;
  const newestWhere = newest ? unitWhere(t, newest) : undefined;
  // What its Continue card would play: a hero that stands alone takes that
  // card's place, and New for you may know an older half-watched episode.
  const continuing =
    hero.continuing?.source === "jellyfin" ? hero.continuing : undefined;
  const play = continuing?.play ?? continuing?.item ?? entry.play;
  const playWhere = play ? unitWhere(t, play) : undefined;
  const meta =
    hero.reason === "new"
      ? newestWhere
        ? t("adafin.home.hero_episode_out", { position: newestWhere })
        : card.mediaLabel
      : [card.progress?.where ?? card.mediaLabel, card.progress?.left]
          .filter(Boolean)
          .join(" · ");
  const action: HeroModel["action"] = play
    ? {
        label: startedPlaying(play)
          ? playWhere
            ? t("adafin.home.resume_at", { where: playWhere })
            : t("adafin.home.resume")
          : playWhere
            ? t("adafin.home.play_at", { where: playWhere })
            : t("adafin.home.play"),
        icon: "play",
        run: { kind: "play", item: play },
      }
    : {
        label: t("adafin.home.open"),
        icon: "chevronRight",
        run: { kind: "open", href: titleHref(entry) ?? card.route ?? "/" },
      };
  return {
    key: `${hero.reason}:${entry.titleKey}`,
    image: card.poster,
    eyebrow,
    title,
    kind: card.mediaKind,
    meta,
    action,
    open: titleHref(entry),
    entry,
    continuing: hero.continuing,
  };
};

const manhwaHero = (
  hero: HeroEntry,
  entry: ManhwaEntry,
  context: HomeCardContext,
): HeroModel => {
  const { t } = context;
  const { series } = entry;
  const card = fromManhwaSeries(series, manhwaOptions(context, series));
  const count = series.newChapters.length;
  const eyebrow =
    hero.reason === "new"
      ? count > 1
        ? t("adafin.home.hero_new_chapters", { count })
        : t("adafin.home.hero_new_chapter")
      : t("adafin.home.hero_continue_reading");
  const resume = series.resume;
  const where = resume ? chapterLabel(t, resume.number) : undefined;
  const meta =
    hero.reason === "new"
      ? (chapterNumbers(t, series.newChapters) ?? card.mediaLabel)
      : [where, card.progress?.left].filter(Boolean).join(" · ") ||
        card.mediaLabel;
  // Page 1 of the bridge's resume target is not started.
  const action: HeroModel["action"] =
    resume && where
      ? {
          label:
            resume.page > 1
              ? t("adafin.home.resume_at", { where })
              : t("adafin.home.read_at", { where }),
          icon: "manhwa",
          run: {
            kind: "open",
            href: manhwaReaderHref(
              series.id,
              resume.bookId,
              resume.page > 1 ? resume.page : undefined,
            ),
          },
        }
      : {
          label: t("adafin.home.open"),
          icon: "chevronRight",
          run: { kind: "open", href: manhwaSeriesHref(series.id) },
        };
  return {
    key: `${hero.reason}:${entry.titleKey}`,
    image: card.poster,
    eyebrow,
    title: series.title,
    kind: "manhwa",
    meta,
    action,
    open: manhwaSeriesHref(series.id),
    entry,
    continuing: hero.continuing,
  };
};

export const heroModel = (
  hero: HeroEntry,
  context: HomeCardContext,
): HeroModel | undefined =>
  hero.entry.source === "manhwa"
    ? manhwaHero(hero, hero.entry, context)
    : videoHero(hero, hero.entry, context);

export const cardsFor = (
  entries: readonly HomeEntry[],
  make: (entry: HomeEntry, context: HomeCardContext) => CardModel | undefined,
  context: HomeCardContext,
): CardModel[] =>
  entries
    .map((entry) => make(entry, context))
    .filter((card): card is CardModel => card !== undefined);
