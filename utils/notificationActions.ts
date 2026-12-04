import type { Api } from "@jellyfin/sdk";
import {
  ACTION_PAUSE_HOURS,
  ITEM_ID,
  NOTIFICATION_ACTIONS,
  NOTIFICATION_CATEGORIES,
} from "@/constants/Notifications";
import {
  type MyNotifications,
  muteShow,
  pauseNotifications,
} from "./notificationPreferences";

const TITLES: Record<string, string> = {
  [NOTIFICATION_ACTIONS.pause]: "home.settings.notifications.actions.pause",
  [NOTIFICATION_ACTIONS.muteShow]:
    "home.settings.notifications.actions.mute_show",
};

type CategoryApi = {
  setNotificationCategoryAsync: (
    id: string,
    actions: {
      identifier: string;
      buttonTitle: string;
      options: { opensAppToForeground: boolean };
    }[],
  ) => Promise<unknown> | unknown;
};

export const registerNotificationCategories = async (
  notifications: CategoryApi,
  t: (key: string) => string,
): Promise<void> => {
  // Sequential: on iOS each call reads and writes back all categories.
  for (const [category, actions] of Object.entries(NOTIFICATION_CATEGORIES)) {
    await notifications.setNotificationCategoryAsync(
      category,
      actions.map((action) => ({
        identifier: action,
        buttonTitle: t(TITLES[action]),
        // A background button is never heard on iOS once the app was killed.
        options: { opensAppToForeground: true },
      })),
    );
  }
};

type ActionResponse = {
  actionIdentifier: string;
  notification: { request: { content: { data?: Record<string, unknown> } } };
};

export const handleNotificationAction = async (
  response: ActionResponse,
  api: Api,
): Promise<{ done: "paused" | "muted"; mine: MyNotifications } | null> => {
  switch (response.actionIdentifier) {
    case NOTIFICATION_ACTIONS.pause:
      return {
        done: "paused",
        mine: await pauseNotifications(api, ACTION_PAUSE_HOURS),
      };
    case NOTIFICATION_ACTIONS.muteShow: {
      // Anyone with the push token can send one, so the data is validated.
      const seriesId = response.notification.request.content.data?.seriesId;
      if (typeof seriesId !== "string" || !ITEM_ID.test(seriesId)) return null;
      return { done: "muted", mine: await muteShow(api, seriesId) };
    }
    default:
      return null;
  }
};
