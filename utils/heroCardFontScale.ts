import {
  HERO_CARD_MAX_FONT_SCALE,
  HERO_UNCAPPED_WINDOW_WIDTH,
} from "@/constants/Hero";

/** Null: the hero cards follow the system's font scale. */
export const heroCardMaxFontScale = (windowWidth: number): number | null =>
  windowWidth < HERO_UNCAPPED_WINDOW_WIDTH ? HERO_CARD_MAX_FONT_SCALE : null;
