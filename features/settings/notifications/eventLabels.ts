import {
  AWAITED_TITLE_EVENT,
  ITEM_ADDED_EVENT,
} from "@/constants/Notifications";

export const EVENT_LABELS: Record<string, { title: string; help?: string }> = {
  [ITEM_ADDED_EVENT]: {
    title: "home.settings.notifications.events.item_added",
  },
  chapterAdded: {
    title: "home.settings.notifications.events.chapter_added",
    help: "home.settings.notifications.events.chapter_added_help",
  },
  seerrRequests: {
    title: "home.settings.notifications.events.seerr_requests",
    help: "home.settings.notifications.events.seerr_requests_help",
  },
  userLockedOut: {
    title: "home.settings.notifications.events.user_locked_out",
  },
  [AWAITED_TITLE_EVENT]: {
    title: "home.settings.notifications.events.awaited_title",
    help: "home.settings.notifications.events.awaited_title_help",
  },
  seerrPending: {
    title: "home.settings.notifications.events.seerr_pending",
    help: "home.settings.notifications.events.seerr_pending_help",
  },
  sessionStarted: {
    title: "home.settings.notifications.events.session_started",
  },
  playbackStarted: {
    title: "home.settings.notifications.events.playback_started",
  },
  signInFailed: { title: "home.settings.notifications.events.sign_in_failed" },
  taskFailed: { title: "home.settings.notifications.events.task_failed" },
  pluginChanged: {
    title: "home.settings.notifications.events.plugin_changed",
    help: "home.settings.notifications.events.plugin_changed_help",
  },
};
