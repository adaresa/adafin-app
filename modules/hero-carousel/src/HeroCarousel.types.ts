import type { StyleProp, ViewStyle } from "react-native";

export type HeroCarouselItem = {
  id: string;
  title: string;
  subtitle?: string | null;
  overview: string;
  /** Localized chip text. */
  label?: string | null;
  /** SF Symbol name. */
  labelIcon?: string | null;
  backdropUrl?: string | null;
  logoUrl?: string | null;
  posterUrl?: string | null;
  /** Localized. */
  badges: string[];
  communityRating?: number | null;
  /** 0–1; a bar shows when > 0. */
  progress?: number | null;
};

export type HeroCarouselFilterOption = {
  /** Echoed back by `onFilterToggle`. */
  key: string;
  label: string;
  /** Ignored when `destructive`. */
  enabled: boolean;
  /** A red one-way action instead of a checkmark toggle. */
  destructive?: boolean;
};

export type HeroCarouselFilterSection = {
  key: string;
  /** Omit for an untitled group (a divider). */
  title?: string | null;
  options: HeroCarouselFilterOption[];
};

export type HeroCarouselItemPressEvent = {
  id: string;
};

export type HeroCarouselFilterToggleEvent = {
  key: string;
};

export type HeroCarouselViewProps = {
  items: HeroCarouselItem[];
  imageHeaders?: Record<string, string>;
  /** Empty or omitted hides the filter button. */
  filterSections?: HeroCarouselFilterSection[];
  filterLabel?: string;
  /** Cap on the cards' font scale; the filter menu always follows the system. */
  maxFontScale?: number | null;
  onItemPress?: (event: { nativeEvent: HeroCarouselItemPressEvent }) => void;
  /** The caller owns the new state. */
  onFilterToggle?: (event: {
    nativeEvent: HeroCarouselFilterToggleEvent;
  }) => void;
  style?: StyleProp<ViewStyle>;
};
