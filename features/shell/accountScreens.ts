/**
 * Every page of the `(account)` stack and its title: a translation key, or a
 * plugin's own untranslated name. `null` leaves the title to the page or hides
 * the header. With `drawsTitle` the page shows it (`SettingsPage`), and the bar
 * only names the page to a screen reader. The spec fails when a route file has no entry here.
 */
export type AccountTitle =
  | { key: string; drawsTitle?: true }
  | { text: string; drawsTitle?: true }
  | { header: false }
  | null;

export const ACCOUNT_SCREENS: Record<string, AccountTitle> = {
  account: { header: false },
  "switch-account": { key: "adafin.shell.switch_account", drawsTitle: true },
  "download-settings": {
    key: "adafin.shell.download_settings",
    drawsTitle: true,
  },
  settings: { key: "home.settings.settings_title", drawsTitle: true },
  "sessions/index": { key: "home.sessions.title", drawsTitle: true },
  "companion-login": { key: "companion_login.title" },
  "settings/playback-controls/page": {
    key: "home.settings.playback_controls.title",
    drawsTitle: true,
  },
  "settings/audio-subtitles/page": {
    key: "home.settings.audio_subtitles.title",
    drawsTitle: true,
  },
  "settings/segment-skip/page": {
    key: "home.settings.other.segment_skip_settings",
    drawsTitle: true,
  },
  "settings/advanced/page": {
    key: "home.settings.advanced.title",
    drawsTitle: true,
  },
  "settings/advanced/player/page": {
    key: "home.settings.advanced.player",
    drawsTitle: true,
  },
  "settings/advanced/streaming/page": {
    key: "home.settings.advanced.streaming",
    drawsTitle: true,
  },
  "settings/advanced/audio-subtitles/page": {
    key: "home.settings.advanced.audio_subtitles",
    drawsTitle: true,
  },
  "settings/appearance/page": {
    key: "home.settings.appearance.title",
    drawsTitle: true,
  },
  "settings/hide-libraries/page": {
    key: "home.settings.other.hide_libraries",
    drawsTitle: true,
  },
  "settings/music/page": { key: "home.settings.music.title", drawsTitle: true },
  "settings/plugins/page": {
    key: "home.settings.plugins.plugins_title",
    drawsTitle: true,
  },
  "settings/plugins/marlin-search/page": {
    text: "Marlin Search",
    drawsTitle: true,
  },
  "settings/plugins/seerr/page": { text: "Seerr", drawsTitle: true },
  "settings/plugins/streamystats/page": {
    text: "Streamystats",
    drawsTitle: true,
  },
  "settings/plugins/kefinTweaks/page": {
    text: "KefinTweaks",
    drawsTitle: true,
  },
  "settings/logs/page": {
    key: "home.settings.logs.logs_title",
    drawsTitle: true,
  },
  "settings/network/page": {
    key: "home.settings.network.title",
    drawsTitle: true,
  },
  "settings/notifications/page": {
    key: "home.settings.notifications.title",
    drawsTitle: true,
  },
  "settings/about/page": { key: "adafin.about.title", drawsTitle: true },
  "settings/about/licenses": { key: "adafin.about.open_source_licenses" },
  "settings/about/player": { key: "adafin.about.player_title" },
  "settings/about/license": null,
  "settings/about/design-gallery": null,
  "settings/about/perf-trace": { text: "Performance trace" },
};
