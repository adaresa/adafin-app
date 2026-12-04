import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

const DAY_MS = 86_400_000;

const dayKey = (year: number, month: number, day: number) =>
  `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

export const localDayKey = (now: Date) =>
  dayKey(now.getFullYear(), now.getMonth(), now.getDate());

/**
 * Providers give a day, stored as midnight UTC, which local time would shift to the day
 * before west of UTC; any other time carries a zone and is read locally.
 */
export const airDayKey = (premiereDate?: string | null): string | null => {
  if (!premiereDate) return null;
  const date = new Date(premiereDate);
  const time = date.getTime();
  if (Number.isNaN(time)) return null;
  return time % DAY_MS === 0
    ? dayKey(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
    : localDayKey(date);
};

export type AirDayGroup = { day: string; items: BaseItemDto[] };

/** Earliest day first, each episode once: pages overlap if the library changes between them. */
export const groupByAirDay = (items: BaseItemDto[]): AirDayGroup[] => {
  const groups = new Map<string, BaseItemDto[]>();
  const seen = new Set<string>();
  for (const item of items) {
    const day = airDayKey(item.PremiereDate);
    if (!item.Id || !day || seen.has(item.Id)) continue;
    seen.add(item.Id);
    groups.set(day, [...(groups.get(day) ?? []), item]);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, dayItems]) => ({ day, items: dayItems }));
};

export const airDayOffset = (day: string, now: Date): number =>
  Math.round((Date.parse(day) - Date.parse(localDayKey(now))) / DAY_MS);

export const formatAirDay = (day: string, locale?: string): string =>
  new Date(day).toLocaleDateString(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

/** Providers write it freely ("21:00", "9:00 PM"); anything else is shown as is. */
export const formatAirTime = (
  airTime?: string | null,
  locale?: string,
): string | null => {
  const raw = airTime?.trim();
  if (!raw) return null;
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i.exec(raw);
  if (!match) return raw;
  const meridiem = match[3]?.toLowerCase();
  const hours = meridiem
    ? (Number(match[1]) % 12) + (meridiem === "pm" ? 12 : 0)
    : Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return raw;
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString(locale, {
    hour: "numeric",
    minute: "2-digit",
  });
};

/** `/Shows/Upcoming` reports the page size as its total, so only a short page ends it. */
export const nextUpcomingStartIndex = (
  pages: BaseItemDto[][],
  pageSize: number,
): number | undefined =>
  (pages.at(-1)?.length ?? 0) < pageSize
    ? undefined
    : pages.reduce((count, page) => count + page.length, 0);

/** As Jellyfin Web: unaired until the premiere date, missing from then on. */
export const episodeAvailability = (
  item: BaseItemDto | null | undefined,
  now: Date = new Date(),
): "unaired" | "missing" | null => {
  if (item?.Type !== "Episode" || item.LocationType !== "Virtual") return null;
  const day = airDayKey(item.PremiereDate);
  return day && airDayOffset(day, now) > 0 ? "unaired" : "missing";
};
