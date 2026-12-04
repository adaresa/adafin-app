import type { NotificationPause } from "@/utils/notificationPreferences";

// No end means until turned back on. The server keeps a pause after it ends.
export const pauseState = (
  pause: NotificationPause | null,
  now: Date,
): { paused: boolean; until: Date | null } => {
  if (!pause) return { paused: false, until: null };
  if (!pause.until) return { paused: true, until: null };

  const until = new Date(pause.until);
  return until > now ? { paused: true, until } : { paused: false, until: null };
};

export const pauseUntilText = (
  until: Date,
  now: Date,
  locale?: string,
  timeZone?: string,
): string => {
  const time = { hour: "2-digit", minute: "2-digit", timeZone } as const;
  const day = (date: Date) => date.toLocaleDateString(locale, { timeZone });

  return day(until) === day(now)
    ? until.toLocaleTimeString(locale, time)
    : until.toLocaleString(locale, { weekday: "short", ...time });
};
