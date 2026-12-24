/** One shape every card renders from, whatever source an adapter built it from. */
import type { Href } from "expo-router";
import type { RequestState } from "@/features/search/requestStatus";

export type CardKind =
  | "movie"
  | "series"
  | "episode"
  | "manhwa"
  | "chapter"
  | "album";

/** What the kind marker shows: the medium, not the item's level. */
export type MediaKind = "movie" | "show" | "manhwa" | "music";

export interface CardImage {
  /** Absent: the card draws a placeholder. */
  uri?: string;
  headers?: Record<string, string>;
  aspect: number;
  blurhash?: string;
  /** `inset` draws a portrait image sharp on a blurred copy (the bridge serves no page thumbnails). */
  fit: "fill" | "inset";
  /**
   * Runs the first load, for a server with a request budget (the bridge's
   * `maxConcurrentRequests`). `drop` aborts once no card shows the image.
   */
  admit?: (
    load: () => Promise<unknown>,
    drop?: AbortSignal,
  ) => Promise<unknown>;
}

export interface CardProgress {
  fraction: number;
  /** "S2 · E4", "Chapter 52", "Movie". */
  where?: string;
  /** "18 min left", "49 pages left", "Next up", "Watched". */
  left?: string;
}

export interface CardBadges {
  /** 0 hides the badge. */
  newCount: number;
  newLabel?: string;
  downloaded: boolean;
  finished: boolean;
}

/** A title that can be requested: where that stands, for a card that shows it on the poster. */
export interface CardRequest {
  state: RequestState;
  /** The state in words; absent when nobody has asked for it. */
  label?: string;
  /** What stands under the name instead of the state. */
  detail?: string;
}

export interface CardModel {
  /** Unique within one list. */
  id: string;
  kind: CardKind;
  mediaKind: MediaKind;
  mediaLabel: string;
  title: string;
  subtitle?: string;
  /** 2:3. */
  poster: CardImage;
  /** 16:9. */
  wide: CardImage;
  progress?: CardProgress;
  badges: CardBadges;
  request?: CardRequest;
  /** Absent for a card that only shows. */
  route?: Href;
  accessibilityLabel: string;
}

export type UnitStatus = "new" | "inProgress" | "finished" | "unplayed";

export interface UnitModel extends CardModel {
  /** "4. The Undertow", "Chapter 52". */
  rowTitle: string;
  /** "48 min", "63 pages", or the chapter's series. */
  detail?: string;
  status: UnitStatus;
  statusLabel?: string;
}

export const clampFraction = (value: number): number =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
