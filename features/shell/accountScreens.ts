/**
 * Every page of the `(account)` stack and its title: a translation key, or a
 * plugin's own untranslated name. `null` leaves the title to the page or hides
 * the header. The spec fails when a route file has no entry here.
 */
export type AccountTitle =
  | { key: string }
  | { text: string }
  | { header: false }
  | null;

export const ACCOUNT_SCREENS: Record<string, AccountTitle> = {
  account: { header: false },
  "switch-account": { key: "adafin.shell.switch_account" },
  "download-settings": { key: "adafin.shell.download_settings" },
  settings: { key: "home.settings.settings_title" },
  "sessions/index": { key: "home.sessions.title" },
  "companion-login": { key: "companion_login.title" },
  "settings/playback-controls/page": {
    key: "home.settings.playback_controls.title",
  },
  "settings/audio-subtitles/page": {
    key: "home.settings.audio_subtitles.title",
  },
  "settings/segment-skip/page": {
    key: "home.settings.other.segment_skip_settings",
  },
  "settings/advanced/page": { key: "home.settings.advanced.title" },
  "settings/advanced/player/page": { key: "home.settings.advanced.player" },
  "settings/advanced/streaming/page": {
    key: "home.settings.advanced.streaming",
  },
  "settings/advanced/audio-subtitles/page": {
    key: "home.settings.audio_subtitles.title",
  },
  "settings/appearance/page": { key: "home.settings.appearance.title" },
  "settings/appearance/hide-libraries/page": {
    key: "home.settings.other.hide_libraries",
  },
  "settings/hide-libraries/page": { key: "home.settings.other.hide_libraries" },
  "settings/music/page": { key: "home.settings.music.title" },
  "settings/plugins/page": { key: "home.settings.plugins.plugins_title" },
  "settings/plugins/marlin-search/page": { text: "Marlin Search" },
  "settings/plugins/seerr/page": { text: "Seerr" },
  "settings/plugins/streamystats/page": { text: "Streamystats" },
  "settings/plugins/kefinTweaks/page": { text: "KefinTweaks" },
  "settings/intro/page": { key: "home.settings.intro.title" },
  "settings/logs/page": { key: "home.settings.logs.logs_title" },
  "settings/network/page": { key: "home.settings.network.title" },
  "settings/notifications/page": {
    key: "home.settings.notifications.title",
  },
  "settings/about/page": { key: "adafin.about.title" },
  "settings/about/licenses": { key: "adafin.about.open_source_licenses" },
  "settings/about/player": { key: "adafin.about.player_title" },
  "settings/about/license": null,
  "settings/about/design-gallery": null,
  "settings/about/perf-trace": { text: "Performance trace" },
};
