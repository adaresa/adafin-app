/**
 * Home's entries as the M7 cards and the featured hero's words. Pure: the
 * screen passes what the adapters need (the API for image URLs, the manhwa
 * session's headers and budget, what is downloaded).
 */
import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { Href } from "expo-router";
import type { TFunction } from "i18next";
import type { TideIconName } from "@/adafin/design/components/TideIcon";
import { sizes } from "@/adafin/design/space";
import {
  manhwaReaderHref,
  manhwaSeriesHref,
} from "@/adafin/manhwa/library/navigation";
import type { CardImage, CardModel, MediaKind } from "@/adafin/media/cardModel";
import {
  chapterLabel,
  chapterNumbers,
  episodePosition,
} from "@/adafin/media/format";
import { fromJellyfin } from "@/adafin/media/fromJellyfin";
import {
  fromManhwaResume,
  fromManhwaSeries,
  type ManhwaCardOptions,
} from "@/adafin/media/fromManhwa";
import type { HeroEntry, HomeEntry, JellyfinEntry, ManhwaEntry } from "./feed";

export interface HomeCardContext {
  t: TFunction;
  api: Api | null | undefined;
  /** The manhwa session's cover headers and request budget. */
  manhwa: Pick<ManhwaCardOptions, "imageHeaders" | "admit">;
  /** Jellyfin item IDs with a downloaded copy. */
  downloadedItems: ReadonlySet<string>;
  /** Manhwa book IDs readable offline. */
  downloadedBooks: ReadonlySet<string>;
  /** Manhwa series IDs with any chapter downloaded. */
  downloadedSeries: ReadonlySet<string>;
  /** The hero's width, for its image request. */
  heroWidth?: number;
}

/** What a tap on Home starts. */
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

/** A Continue card: the landscape card that resumes. */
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
    downloaded: context.downloadedItems.has(entry.item.Id ?? ""),
    wideWidth: sizes.continueWidth,
  });
  return card ? { ...card, id: entry.key } : undefined;
};

/** A New for you poster: the "N new" badge, and the title's page on tap. */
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
  // A group of new episodes is its show: say which arrived last, if known.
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

/** A Recently added poster, with the kind marker under it. */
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

/** What the featured hero shows for one page. */
export interface HeroModel {
  key: string;
  image: CardImage;
  eyebrow: string;
  title: string;
  kind: MediaKind;
  meta: string;
  action: { label: string; icon: TideIconName; run: HomeAction };
  /** The title's page, when the artwork is tapped. */
  open?: Href;
  entry: HomeEntry;
}

/** "S2 · E4" for an episode, nothing for a film. */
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
  const play = entry.play;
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
  // The bridge's resume target is the chapter in progress, or the next
  // unread one once the last is finished; page 1 is not started.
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
  };
};

export const heroModel = (
  hero: HeroEntry,
  context: HomeCardContext,
): HeroModel | undefined =>
  hero.entry.source === "manhwa"
    ? manhwaHero(hero, hero.entry, context)
    : videoHero(hero, hero.entry, context);

/** Cards for a row, leaving out what the adapters cannot draw. */
export const cardsFor = (
  entries: readonly HomeEntry[],
  make: (entry: HomeEntry, context: HomeCardContext) => CardModel | undefined,
  context: HomeCardContext,
): CardModel[] =>
  entries
    .map((entry) => make(entry, context))
    .filter((card): card is CardModel => card !== undefined);
