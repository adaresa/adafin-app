import { TVTypographyScale, useSettings } from "@/utils/atoms/settings";
import { scaleSize } from "@/utils/scaleSize";

// Base values are at 1920x1080, scaled to the screen with scaleSize() and then by
// the tvTypographyScale setting.

export const TVTypography = {
  /** Hero titles, movie and show names. */
  display: 84,
  title: 54,
  /** Section headers: the serif, a little over the body it stands beside. */
  heading: 46,
  /** Overview, actor names, card titles, metadata. */
  body: 40,
  /** Secondary text and labels. */
  callout: 34,
};

const scaleMultipliers: Record<TVTypographyScale, number> = {
  [TVTypographyScale.Small]: 0.6,
  [TVTypographyScale.Default]: 0.7,
  [TVTypographyScale.Large]: 0.84,
  [TVTypographyScale.ExtraLarge]: 0.98,
};

export type ScaledTVTypography = {
  display: number;
  title: number;
  heading: number;
  body: number;
  callout: number;
};

export const useScaledTVTypography = (): ScaledTVTypography => {
  const { settings } = useSettings();
  const scale =
    scaleMultipliers[settings.tvTypographyScale] ??
    scaleMultipliers[TVTypographyScale.Default];

  return {
    display: Math.round(scaleSize(TVTypography.display) * scale),
    title: Math.round(scaleSize(TVTypography.title) * scale),
    heading: Math.round(scaleSize(TVTypography.heading) * scale),
    body: Math.round(scaleSize(TVTypography.body) * scale),
    callout: Math.round(scaleSize(TVTypography.callout) * scale),
  };
};
