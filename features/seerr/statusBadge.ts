import { MediaStatus } from "./types";

export type SeerrStatusTone =
  | "pending"
  | "processing"
  | "partial"
  | "available"
  | "blocklisted"
  | "request";

export type SeerrStatusIconName =
  | "bell"
  | "clock"
  | "minus"
  | "check"
  | "eye-off"
  | "plus";

const BADGES: Partial<
  Record<MediaStatus, { icon: SeerrStatusIconName; tone: SeerrStatusTone }>
> = {
  [MediaStatus.PENDING]: { icon: "bell", tone: "pending" },
  [MediaStatus.PROCESSING]: { icon: "clock", tone: "processing" },
  [MediaStatus.PARTIALLY_AVAILABLE]: { icon: "minus", tone: "partial" },
  [MediaStatus.AVAILABLE]: { icon: "check", tone: "available" },
  [MediaStatus.BLOCKLISTED]: { icon: "eye-off", tone: "blocklisted" },
};

// As Seerr's StatusBadgeMini; an unknown title gets a "+" when requestable.
export const seerrStatusBadge = (
  status: MediaStatus | undefined,
  canRequest: boolean,
): { icon: SeerrStatusIconName; tone: SeerrStatusTone } | undefined => {
  const badge = status === undefined ? undefined : BADGES[status];
  if (badge) return badge;
  return canRequest ? { icon: "plus", tone: "request" } : undefined;
};
