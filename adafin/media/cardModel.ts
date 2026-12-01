/**
 * One shape every card, row and continue card renders from (design brief
 * §4.1). Adapters build it from Jellyfin items and from the manhwa bridge's
 * series and chapters; components only ever see a `CardModel` and never ask
 * where it came from.
 */
import type { Href } from "expo-router";

/** Titles (movie, series, manhwa) and units (episode, chapter). */
export type CardKind = "movie" | "series" | "episode" | "manhwa" | "chapter";

/** What the kind marker shows: the medium, not the item's level. */
export type MediaKind = "movie" | "show" | "manhwa";

export interface CardImage {
  /** Absent when the item has no such image: the card draws a placeholder. */
  uri?: string;
  /** Request headers the image needs (the manhwa session). */
  headers?: Record<string, string>;
  /** Width over height of the box the card draws. */
  aspect: number;
  blurhash?: string;
  /**
   * How a landscape box shows a portrait image: `fill` crops it, `inset`
   * draws it sharp on a blurred copy of itself (a chapter's cover until the
   * bridge serves page thumbnails, brief §4.2).
   */
  fit: "fill" | "inset";
  /**
   * Runs the first load of this image, for a server with a request budget
   * (the bridge's `maxConcurrentRequests`): the image waits for it before it
   * loads. Absent, the image loads at once.
   */
  admit?: (load: () => Promise<unknown>) => Promise<unknown>;
}

export interface CardProgress {
  /** 0–1. */
  fraction: number;
  /** Where you are: "S2 · E4", "Chapter 52", "Movie". */
  where?: string;
  /** What's left: "18 min left", "49 pages left", "Next up", "Watched". */
  left?: string;
}

export interface CardBadges {
  /** New units since the last visit; 0 hides the badge. */
  newCount: number;
  /** The badge's text, "2 new" or "New". */
  newLabel?: string;
  downloaded: boolean;
  /** Watched or read to the end. */
  finished: boolean;
}

export interface CardModel {
  /** Unique within one list. */
  id: string;
  kind: CardKind;
  mediaKind: MediaKind;
  /** The kind marker's word: "Show", "Movie", "Manhwa". */
  mediaLabel: string;
  title: string;
  /** One secondary line under the title. */
  subtitle?: string;
  /** The 2:3 image: a poster or a cover. */
  poster: CardImage;
  /** The 16:9 image: a still, a backdrop, or a chapter's inset cover. */
  wide: CardImage;
  progress?: CardProgress;
  badges: CardBadges;
  /** Where a tap goes; absent for a card that only shows. */
  route?: Href;
  /** What VoiceOver reads for the whole card. */
  accessibilityLabel: string;
}

/** A unit's status in a list row (brief §4.4, slot 6). */
export type UnitStatus = "new" | "inProgress" | "finished" | "unplayed";

/** A unit row's model: a card plus the row's own lines. */
export interface UnitModel extends CardModel {
  /** The row's first line: "4. The Undertow", "Chapter 52". */
  rowTitle: string;
  /** Length: "48 min", "63 pages", or the chapter's series. */
  detail?: string;
  status: UnitStatus;
  /** The status in words, empty for an unplayed unit. */
  statusLabel?: string;
}

export const clampFraction = (value: number): number =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
