import { useMemo } from "react";
import { TVTypographyScale, useSettings } from "@/utils/atoms/settings";
import { scaleSize } from "@/utils/scaleSize";

// Base values are at 1920x1080, scaled to the screen with scaleSize() and then by
// the tvTypographyScale setting.

/** Widths; heights follow the aspect ratio (poster 10:15, the others 16:9). */
export const TVPosterSizes = {
  poster: 300,
  landscape: 470,
  episode: 440,
} as const;

/** Distance from a growing TV grid's end, at 1080p, that asks for the next page. */
export const TV_GRID_LOAD_MORE_DISTANCE = 600;

/** Moving along a row does not load the art of every card it crosses. */
export const TV_BACKDROP_DEBOUNCE_MS = 300;

export const TV_BACKDROP_CROSSFADE_MS = 500;

/**
 * Below the safe area. Android TV's top tab bar is drawn over the page with no
 * background, so scrolling text starts there (TVBelowTabBar).
 */
export const TV_TOP_TAB_BAR_CLEARANCE = 70;

const TVGaps = {
  item: 24,
  section: 32,
  small: 12,
  large: 48,
} as const;

export const TVPadding = {
  /** Static: matches the native search inset. */
  horizontal: 80,
  /** Room for the 1.05x focus scale. */
  scale: 20,
  vertical: 24,
  /** Share of screen height. */
  heroHeight: 0.6,
} as const;

export const TVAnimation = {
  focusScale: 1.05,
} as const;

/** Applied to poster sizes and gaps. */
const sizeScaleMultipliers: Record<TVTypographyScale, number> = {
  [TVTypographyScale.Small]: 0.53,
  [TVTypographyScale.Default]: 0.63,
  [TVTypographyScale.Large]: 0.77,
  [TVTypographyScale.ExtraLarge]: 0.84,
};

export type ScaledTVPosterSizes = {
  poster: number;
  landscape: number;
  episode: number;
};

export type ScaledTVGaps = {
  item: number;
  section: number;
  small: number;
  large: number;
};

export type ScaledTVPadding = {
  horizontal: number;
  scale: number;
  vertical: number;
  heroHeight: number;
};

export type ScaledTVSizes = {
  posters: ScaledTVPosterSizes;
  gaps: ScaledTVGaps;
  padding: ScaledTVPadding;
  animation: typeof TVAnimation;
};

export const useScaledTVSizes = (): ScaledTVSizes => {
  const { settings } = useSettings();
  const scale =
    sizeScaleMultipliers[settings.tvTypographyScale] ??
    sizeScaleMultipliers[TVTypographyScale.Default];

  return {
    posters: {
      poster: Math.round(scaleSize(TVPosterSizes.poster) * scale),
      landscape: Math.round(scaleSize(TVPosterSizes.landscape) * scale),
      episode: Math.round(scaleSize(TVPosterSizes.episode) * scale),
    },
    gaps: {
      item: Math.round(scaleSize(TVGaps.item) * scale),
      section: Math.round(scaleSize(TVGaps.section) * scale),
      small: Math.round(scaleSize(TVGaps.small) * scale),
      large: Math.round(scaleSize(TVGaps.large) * scale),
    },
    padding: {
      // The native tvOS search bar inset is fixed and ignores the type scale.
      horizontal: TVPadding.horizontal,
      scale: Math.round(scaleSize(TVPadding.scale) * scale),
      vertical: Math.round(scaleSize(TVPadding.vertical) * scale),
      heroHeight: TVPadding.heroHeight * scale,
    },
    animation: TVAnimation,
  };
};

/** One object while the sizes stay the same, so it can be a dependency. */
export const useScaledTVPosterSizes = (): ScaledTVPosterSizes => {
  const { poster, landscape, episode } = useScaledTVSizes().posters;
  return useMemo(
    () => ({ poster, landscape, episode }),
    [poster, landscape, episode],
  );
};
