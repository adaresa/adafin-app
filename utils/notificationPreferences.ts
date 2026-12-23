import type { Api } from "@jellyfin/sdk";
import { MY_NOTIFICATIONS_QUERY } from "@/constants/Notifications";
import { notificationPaths } from "@/utils/notificationPaths";

/** No end means until it is turned back on. */
export type NotificationPause = { until?: string | null };

export type FollowChoice = { favorites: boolean; started: boolean };

export type MyEvent = { key: string; family: string; enabled: boolean };

export type MyLibrary = { id: string; name: string; enabled: boolean };

export type MyShow = { id: string; name: string };

export type MyNotifications = {
  pause: NotificationPause | null;
  events: MyEvent[];
  libraries: MyLibrary[];
  follow: FollowChoice;
  mutedShows: MyShow[];
};

/** The pause and the muted shows have routes of their own. */
export type MyNotificationsUpdate = {
  events: Record<string, boolean>;
  mutedLibraries: string[];
  follow: FollowChoice;
};

export const myNotificationsKey = (basePath?: string, userId?: string) =>
  [
    MY_NOTIFICATIONS_QUERY,
    basePath,
    userId,
    // Another plugin's answer, or its refusal, says nothing about this one's.
    notificationPaths(basePath).mine,
  ] as const;

const minePath = (api: Api): string => notificationPaths(api.basePath).mine;

export const toUpdate = (mine: MyNotifications): MyNotificationsUpdate => ({
  events: Object.fromEntries(
    mine.events.map((event) => [event.key, event.enabled]),
  ),
  mutedLibraries: mine.libraries
    .filter((library) => !library.enabled)
    .map((library) => library.id),
  follow: mine.follow,
});

export const withEvent = (
  mine: MyNotifications,
  key: string,
  enabled: boolean,
): MyNotifications => ({
  ...mine,
  events: mine.events.map((event) =>
    event.key === key ? { ...event, enabled } : event,
  ),
});

export const withLibrary = (
  mine: MyNotifications,
  id: string,
  enabled: boolean,
): MyNotifications => ({
  ...mine,
  libraries: mine.libraries.map((library) =>
    library.id === id ? { ...library, enabled } : library,
  ),
});

export const withFollow = (
  mine: MyNotifications,
  follow: FollowChoice,
): MyNotifications => ({ ...mine, follow });

export const getMyNotifications = async (api: Api): Promise<MyNotifications> =>
  (await api.pluginGet<MyNotifications>(minePath(api))).data;

export const setMyNotifications = async (
  api: Api,
  update: MyNotificationsUpdate,
): Promise<MyNotifications> =>
  (await api.pluginPut<MyNotifications>(minePath(api), update)).data;

/** `null` hours pauses until turned back on. */
export const pauseNotifications = async (
  api: Api,
  hours: number | null,
): Promise<MyNotifications> =>
  (
    await api.pluginPost<MyNotifications>(`${minePath(api)}/pause`, {
      hours,
    })
  ).data;

export const resumeNotifications = async (api: Api): Promise<MyNotifications> =>
  (await api.pluginDelete<MyNotifications>(`${minePath(api)}/pause`)).data;

const showMutePath = (api: Api, seriesId: string): string =>
  `${minePath(api)}/shows/${encodeURIComponent(seriesId)}/mute`;

/** The route takes no body. */
export const muteShow = async (
  api: Api,
  seriesId: string,
): Promise<MyNotifications> =>
  (
    await api.pluginPost<MyNotifications>(
      showMutePath(api, seriesId),
      undefined,
    )
  ).data;

export const unmuteShow = async (
  api: Api,
  seriesId: string,
): Promise<MyNotifications> =>
  (await api.pluginDelete<MyNotifications>(showMutePath(api, seriesId))).data;
