// Values from Tide's tokens (design/colors.ts).
import { tide, withAlpha } from "@/design/colors";
import type { SeerrStatusTone } from "@/features/seerr/statusBadge";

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
  live: "#EF4444",
};

/** Android TV's BlurView only tints, so a TV sheet needs its own backing. */
export const TV_PANEL_BACKING = "rgba(18, 18, 20, 0.96)";

export const TV_SKELETON = "#262626";

/** Requested means approved and on its way. */
export const SeerrStatusColors = {
  available: tide.positive,
  pending: tide.waiting,
  requested: tide.accentText,
} as const;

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

export const SeerrCardColors = {
  surface: tide.surface2,
  fadeFrom: withAlpha(tide.surface, 0.47),
  fadeTo: withAlpha(tide.surface, 1),
  clear: withAlpha(tide.surface, 0),
  requester: tide.textBody,
  label: tide.text2,
} as const;

/** Seerr's warning yellow. */
export const SeerrIssueColors = {
  background: "rgba(234, 179, 8, 0.5)",
  border: "#facc15",
  focused: "rgba(234, 179, 8, 0.8)",
} as const;

export const SheetColors = {
  background: tide.sheet,
  group: tide.surface2,
  separator: tide.surface3,
  secondaryText: tide.text2,
  idle: tide.text3,
} as const;

export const ParallaxPageColors = {
  background: tide.bg,
  clear: withAlpha(tide.bg, 0),
} as const;

/** For the TV, which draws with styles; the phone's SeerrStatusIcon uses classes. */
export const SeerrStatusBadgeColors: Record<SeerrStatusTone, string> = {
  pending: "#eab308",
  processing: "#6366f1",
  partial: "#22c55e",
  available: "#a855f7",
  blocklisted: "#ef4444",
  request: "#16a34a",
};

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
