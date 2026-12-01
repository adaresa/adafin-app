// Adafin: values from Tide's tokens (adafin/design/colors.ts). Names stay
// upstream's so every caller merges unchanged.
import { tide, withAlpha } from "@/adafin/design/colors";
import type { SeerrStatusTone } from "@/utils/seerr/statusBadge";

export const Colors = {
  primary: tide.accent,
  primaryRGB: "rgb(147 51 234)",
  primaryLightRGB: "rgb(192 132 252)",
  text: tide.text,
  background: tide.bg,
  tint: "#fff",
  icon: tide.text2,
  tabIconDefault: tide.text2,
  tabIconSelected: tide.accent,
  // The LIVE badge of a Live TV program, on the cards and in the TV guide.
  live: "#EF4444",
};

/**
 * Behind the content of a TV sheet or panel drawn over a page. Android TV does
 * not blur what is behind a BlurView, it only tints it: without a backing of
 * its own, the page shows through the sheet.
 */
export const TV_PANEL_BACKING = "rgba(18, 18, 20, 0.96)";

/** The placeholders a TV row or page draws in the shape of its content while it loads. */
export const TV_SKELETON = "#262626";

/**
 * What a Seerr status reads as wherever it is spelled out: available in
 * green, pending in amber, requested (approved and on its way) in purple.
 */
export const SeerrStatusColors = {
  available: tide.positive,
  pending: tide.waiting,
  requested: tide.accentText,
} as const;

/** Seerr's badges (its Badge): each tone's fill, edge and text. */
export const SeerrBadgeColors = {
  primary: {
    background: tide.accentSoft,
    border: withAlpha(tide.accent, 0.5),
    text: tide.accentText,
  },
  success: {
    background: withAlpha(tide.positive, 0.16),
    border: withAlpha(tide.positive, 0.5),
    text: tide.positive,
  },
  warning: {
    background: withAlpha(tide.waiting, 0.16),
    border: withAlpha(tide.waiting, 0.5),
    text: tide.waiting,
  },
  danger: {
    background: withAlpha(tide.danger, 0.16),
    border: withAlpha(tide.danger, 0.5),
    text: tide.danger,
  },
} as const;

/** Seerr's request card: its surface, the fade over its backdrop, its text. */
export const SeerrCardColors = {
  surface: tide.surface2,
  fadeFrom: withAlpha(tide.surface, 0.47),
  fadeTo: withAlpha(tide.surface, 1),
  clear: withAlpha(tide.surface, 0),
  requester: tide.textBody,
  label: tide.text2,
} as const;

/** The report issue button of a Seerr page, Seerr's warning yellow. */
export const SeerrIssueColors = {
  background: "rgba(234, 179, 8, 0.5)",
  border: "#facc15",
  /** The TV button with the focus on it. */
  focused: "rgba(234, 179, 8, 0.8)",
} as const;

/** The surfaces of a sheet: its background, a group of rows, their lines. */
export const SheetColors = {
  background: tide.sheet,
  group: tide.surface2,
  separator: tide.surface3,
  secondaryText: tide.text2,
  idle: tide.text3,
} as const;

/** The background of a page drawn under a parallax header (ParallaxPage). */
export const ParallaxPageColors = {
  background: tide.bg,
  /** The background, see-through, for a fade into it. */
  clear: withAlpha(tide.bg, 0),
} as const;

/**
 * Seerr's status badge colours per tone (StatusBadgeMini), for the TV, which
 * draws with styles: the phone's badge (SeerrStatusIcon) has the same ones as
 * classes.
 */
export const SeerrStatusBadgeColors: Record<SeerrStatusTone, string> = {
  pending: "#eab308",
  processing: "#6366f1",
  partial: "#22c55e",
  available: "#a855f7",
  blocklisted: "#ef4444",
  request: "#16a34a",
};

/** Seerr's type badge over a poster: a film in blue, a series in purple. */
export const SeerrMediaBadgeColors = {
  movie: {
    background: "rgba(37, 99, 235, 0.9)",
    border: "rgba(96, 165, 250, 0.4)",
  },
  tv: {
    background: "rgba(147, 51, 234, 0.9)",
    border: "rgba(192, 132, 252, 0.4)",
  },
} as const;
