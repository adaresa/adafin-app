# Adafin fork notes

Adafin is an iPhone client for a user's own Jellyfin server. It is based on the open-source
[Streamyfin](https://github.com/streamyfin/streamyfin) (MPL-2.0) and is not affiliated with it. Since
2026-12-02 it is a hard fork (below). The ledger of upstream files Adafin changed, kept so upstream merges could
be checked against it, stays until step 3 of the lean-down plan removes it; until then, update it in the same
change as the code.

## Rules

- **Hard fork.** Adafin is a hard fork of Streamyfin: there are no more upstream merges. Upstream is watched, and
  the fixes worth having are ported by hand (Watching upstream, below). The last sync ported upstream `develop`
  up to `1207d793` (2026-12-01) onto the base `eb09110` (Last upstream sync, below).
- **Base.** Upstream `develop` at `eb09110` (2026-11-30), not the release tag `v0.55.2`. That tag (2026-10-09) is
  still Expo SDK 57 and React Native tvOS 0.86, and is 142 commits behind; the app is planned on SDK 58, and
  upstream CI built a green iOS IPA at `eb09110`.
- **Merge-only rules, retired.** These rules served clean upstream merges and no longer bind; step 3 of the
  lean-down plan removes what they kept alive: "Streamyfin" left in internal names (comments, type, file and
  target names, storage keys, log subsystems), the no-op `utils/sentry.ts` shim, settings kept unused "to keep
  that file merging" (`sentryEnabled` among them), the scripts kept only for merging (Repository, below), and
  the per-file ledger (Upstream files touched, below). Until step 3, leave them as they are.
- **Rename only what users see and the app's identity** (until step 3). Leave "Streamyfin" in comments, type
  names, file and target names, storage keys, log subsystems and other internal identifiers. Storage keys stay
  after step 3 too, unless their data is migrated.
- **The name is "Adafin"**, one capital (decided 2026-12-01): in text, on screen, as the display name and as the
  Jellyfin client name. Code identifiers that predate that keep their spelling (`useAdaFinSession`, the Swift
  `AdaFinIdentifiers` and `AdaFinFileAttributes`); the `adafin` slug, scheme and folder and the bundle ID
  `com.kvaus.adafin` never change.
- **Our code lives in `adafin/`.** Upstream files get the smallest change that calls into it, marked `Adafin:`
  where the reason is not obvious.
- **`bun run fork:check`** (`adafin/scripts/check-fork.ts`, also in CI through `.github/workflows/linting.yml`)
  fails on a stale `adafin/about/licenses.generated.json`; on upstream's Expo project ID in any file; on any `@sentry` import, require or mock; on "Streamyfin" in `translations/en.json` values or in
  `app.json` `ios.infoPlist` strings; on upstream's identity values in `app.json` and `eas.json`; and on a
  `@react-navigation/*` import in our code (`adafin/`, the Manhwa routes); on the old spelling of the name (capital
  F) as a word in any file, and on an `app.json` `name` or `ADAFIN_CLIENT_NAME` other than "Adafin"; and on
  `className` in `adafin/`:
  NativeWind 2 compiles classes only under `tailwind.config.js`'s `content` (`app/`, `components/`) and drops
  them elsewhere without a warning, so our components use `style`. expo-router 58 bundles its own copy of
  React Navigation, so hooks such as `useIsFocused` must come from `expo-router`: the package's copy finds no
  navigator and throws on render.

## Upstream files touched

| File | Change | Why |
| --- | --- | --- |
| `app.json` | `name` Adafin, `slug` and `scheme` `adafin`, `ios.bundleIdentifier` and `android.package` `com.kvaus.adafin`; location purpose string says Adafin; removed `ios.appleTeamId`, `owner`, `extra.eas.projectId`, `updates`, the `@sentry/react-native/expo` plugin and `android.googleServicesFile` | Identity; no upstream accounts; Sentry removed. Upstream's `google-services.json` is registered for upstream's Android package, so the Google Services Gradle step would fail under ours |
| `eas.json` | Removed `submit.*.ios.appleTeamId` and `ascAppId` | Upstream's Apple team and App Store app |
| `app.config.ts` | Camera purpose string says Adafin; removed the Sentry upload switch; `TODO(eas init)` note | Identity; Sentry removed |
| `package.json`, `bun.lock` | Removed `@sentry/react-native` (and `@sentry/cli` from `trustedDependencies`, the `expo.install.exclude` entry); added the `fork:check` script and put it in `bun run test` | Sentry removed |
| `metro.config.js` | `getDefaultConfig` from `expo/metro-config` instead of Sentry's wrapper | Sentry removed |
| `tsconfig.json` | `adafin/**/*` in `include` | Our code is type-checked |
| `.github/`, `README.md`, `CONTRIBUTING.md`, `SECURITY.md` | Ours now (Repository, below) | Streamyfin's identity, bots and release flows |
| `utils/sentry.ts` | Replaced by no-op exports with the same names (`captureException`, `withScope`, `addBreadcrumb`, `initializeSentryIfConsented`, `wrapRootIfSentryEnabled`, `applySentryConsent`, `sentryDebugInDev`), plus upstream's pure `scrubDeep` | Upstream call sites (`app/_layout.tsx` among them) stay unchanged and merge cleanly. Keep ours when upstream changes this file |
| `components/RouteErrorBoundary.tsx`, `utils/log.tsx`, `utils/reportDataError.ts` | `import * as Sentry from "@/utils/sentry"` instead of the SDK | Same calls, now no-ops |
| `components/settings/PluginSettings.tsx`, `components/IntroSheet.tsx`, `app/(auth)/(account)/settings.tv.tsx` (was `(tabs)/(more)/`) | Removed the crash-report switch, the intro sheet's crash-report block and the dev-only "send test error" button | No crash reporting to consent to. The `sentryEnabled` setting stays in `utils/atoms/settings.ts`, unused, to keep that file merging |
| `test-utils/sentry.ts`, `test-utils/unitSetup.ts`, `components/RouteErrorBoundary.test.tsx`, `utils/log.test.ts`, `utils/reportDataError.test.ts`, `hooks/useAwaitedTitles.test.tsx`, `hooks/useMyNotifications.test.tsx` | Mock `@/utils/sentry` instead of the SDK | Upstream's assertions about what would be reported still run |
| `utils/sentry.test.ts`, `constants/Sentry.test.ts` | Deleted | They test SDK start-up and pin upstream's bundle identifier |
| `utils/atoms/api.ts`, `providers/JellyfinProvider.tsx` (×2) | Client name from `ADAFIN_CLIENT_NAME` (`adafin/identity.ts`) | Jellyfin records sessions and devices as `Adafin`. Server-side policy matches the name exactly: the server must accept the new name before an app that sends it is used (adaresa/adafin #62 for "Adafin") |
| `providers/WebSocketProvider.tsx` | `AppStoreUrl` (unset for now) and `IconUrl` (adafin.app's icon) from `adafin/identity.ts` | Upstream's App Store listing and badge |
| `hooks/useWikidataAwards.ts` | Wikidata `User-Agent` is `Adafin (<source URL>)` | Wikimedia asks clients to identify themselves |
| `translations/en.json` | Eight values say Adafin instead of Streamyfin (one now says "companion plugin"); removed the four crash-report keys | User-visible text. Key names such as `welcome_to_streamyfin` stay |
| `components/login/Login.tsx`, `components/login/TVServerSelectionScreen.tsx` | Heading says Adafin | User-visible text |
| `i18n.ts`, `app/_layout.tsx` | Language offered and followed goes through `adafin/languages.ts` | English only for now (below) |
| `modules/background-downloader/ios/BackgroundDownloaderModule.swift`, `BackgroundDownloaderAppDelegate.swift`, `DownloadContinuedProcessingKeeper.swift` | URLSession and BG task identifiers from `AdaFinIdentifiers` (in the new `AdaFin.swift` next to them); each finished download is excluded from backup | Background downloads keep working under our bundle ID; backup (below) |
| `targets/StreamyfinDownloadActivity/Info.plist` | `CFBundleDisplayName` "Adafin Downloads" | User-visible name of the Live Activity extension |
| `app/(auth)/(tabs)/_layout.tsx` | Calls `useAdaFinSession()` and adds a `(manhwa)` `NativeTabs.Trigger`, hidden on TV and unless the server offers manhwa to this profile | The Manhwa tab (below) |
| `utils/atoms/settings.ts` | `effectiveSettingsAtom` passes its result through `withCapabilitySeerrUrl` | The server's advertised Seerr URL fills the setting when neither the plugin nor the user set one |
| `components/seerr/SeerrAutoLogin.tsx` | Treats the advertised Seerr URL like a plugin-supplied one | So upstream's Quick Connect sign-in to Seerr runs for it |
| `translations/en.json` | `tabs.manhwa` and the `adafin.*` keys | Manhwa tab text |
| `scripts/i18n-keys.config.json` | `adafin` in `srcDirs`; `adafin.manhwa.chapters_read_one` allow-listed (a plural form the checker cannot see) | The i18n check reads our code |
| `CLAUDE.md` | `(manhwa)` in the tab groups, and where the reader route lives | `CLAUDE.test.ts` pins the list |
| `app/_layout.tsx` | A `Stack.Screen` for `(auth)/manhwa-reader` with no header, beside the player's | The reader is full screen above the tabs (below) |
| `app/_layout.tsx` | A side-effect import of `@/adafin/manhwa/progress/backgroundTask`, under the bootstrap imports | expo-task-manager needs the progress task defined when the bundle loads, before the system wakes the app for it (offline chapters, below) |
| `CLAUDE.md` | `adafin-file-attributes` in the native modules; two learned facts (`expo-file-write-is-async`, `flashlist-estimated-layouts-mislead-position`) | `CLAUDE.test.ts` pins the module list |
| `app.json` | M6: rewrote the microphone and local-network purpose strings; removed the camera and location strings, the Wi-Fi information entitlement, `UIFileSharingEnabled`, `LSSupportsOpeningDocumentsInPlace` and `fetch` from `UIBackgroundModes`; `expo-audio` plugin options; `ios.privacyManifests`; Android `WRITE_SETTINGS` and `ACCESS_FINE_LOCATION` removed and blocked, with `RECORD_AUDIO`, coarse location, camera and external storage | App Store review (Compliance, below) |
| `app.config.ts` | M6: the `expo-camera` plugin only while `tvQrSignIn` is on | Features turned off (below) |
| `app/(auth)/(account)/settings.tsx` (was `(tabs)/(more)/`), `app/(auth)/(tabs)/(more)/_layout.tsx` | An **About** row at the end of Settings; `Stack.Screen`s for `settings/about/*`; the Pair with phone group behind `tvQrSignIn` | About and licences; features turned off (Compliance, below) |
| `app/(auth)/(account)/settings/network/page.tsx` (was `(tabs)/(more)/`), `providers/WifiSsidProvider.tsx`, `components/companion/CompanionLoginScreen.tsx` | Behind `ADAFIN_FEATURES` flags: the home Wi-Fi section; expo-location; expo-camera | Features turned off (below) |
| `constants/Notifications.ts` | `EXPO_PROJECT_ID` from the app config instead of upstream's literal | Push tokens for Adafin's own Expo project (below) |
| `test-utils/unitSetup.ts` | Mocks `@/adafin/features` with every flag on | Upstream's specs keep testing upstream's features |
| `package.json` | `licenses` and `eas-build-post-install` scripts; `expo.autolinking.exclude` with expo-camera and expo-location | The licence list is generated (and regenerated on EAS with the pods); features turned off |
| `biome.json` | `adafin/about/licenses.generated.json` excluded | Generated, compared byte for byte by `fork:check` |
| `translations/en.json` | `adafin.about.*` | About text |
| `workflows.test.ts` | Kept only the `native-tests.yml` and `linting.yml` tests | The other workflows it checked are removed (Repository, below) |
| `fingerprint.config.js`, `fingerprint.config.test.ts` | No longer hash `build-apps.yml` | Removed |
| `docs/conventions/contributing-flow.md`, `docs/conventions/performance.md`, `e2e/README.md`, `CLAUDE.md`, `.vscode/extensions.json` | Branch off `main`, sentence-case titles; no CodeRabbit, merge queue, plugin parity or CI perf and emulator runs; no Copilot instructions | Describe the repository as it is now |
| `assets/images/screenshots/`, `assets/` store badges | Deleted | Streamyfin's README images; nothing in the app used them |
| `assets/images/` icons, splash, notification icon, tvOS images; `app.json` icon and splash entries; the login screens' logo | Adafin's logo (below) | Streamyfin's artwork replaced |
| `tailwind.config.js` | `theme.extend.colors` `neutral`, `gray` and `purple` from `adafin/design/tailwind-colors.json` | M7: upstream's classes draw in Tide's palette without editing the screens (Tide, below) |
| `constants/Colors.ts` | Values from Tide's tokens (`Colors`, `SeerrStatusColors`, `SeerrBadgeColors`, `SeerrCardColors`, `SheetColors`, `ParallaxPageColors`); names unchanged | Same; the TV-only `SeerrStatusBadgeColors`, `TV_*`, Seerr issue and media badges keep upstream's |
| `app/_layout.tsx` | `ThemeProvider` gets `TIDE_NAVIGATION_THEME` instead of `DarkTheme` | Page and header backgrounds left to the navigator become Tide's `bg` |
| `translations/en.json`, `scripts/i18n-keys.config.json` | `adafin.media.*`, `adafin.design.*`; two `_one` plural forms allow-listed | The adapters' and components' text |
| `CLAUDE.md` | The `nativewind-palette-stale-in-shared-metro-cache` learned fact | Found while checking M7's palette on the emulator |
| `app/(auth)/(tabs)/(more)/settings*`, `sessions/`, `companion-login.tsx` | **Moved** (git renames, content unchanged but for one href) to `app/(auth)/(account)/` | M8: More left the bar; these pages keep their URLs in the account stack (The tab shell, below). On an upstream merge, changes to the old paths follow the rename; a page upstream **adds** under `(more)/settings/` must be moved there too (in the hidden group nothing reaches it), and then needs a title in `adafin/shell/accountScreens.ts` (`adafin/shell/routes.test.ts` fails until it has one) |
| `app/(auth)/(account)/settings.tsx` | The Pair with phone push says `/companion-login` instead of the `(more)` path | Same |
| `app/(auth)/(tabs)/_layout.tsx` | M8: phone bar Home, Watch (`(libraries)`), Read (`(manhwa)`), Downloads (`(saved)`), Search last; More's trigger always hidden; Tide's bar colours from `adafin/shell/tabBar.ts` (TV keeps its own); `useOfflineStart()`; outline/filled SF Symbols | The tab shell (below) |
| `app/_layout.tsx` | M8: a modal `Stack.Screen` for `(auth)/(account)` | The account sheet |
| `app/(auth)/(tabs)/(home)/_layout.tsx` | M8: Tide's title options and the account avatar after Cast and SyncPlay | Same |
| `app/(auth)/(tabs)/(libraries)/_layout.tsx` | M8: titled Watch, Tide's title options; the header holds Favorites, the display options and the avatar (`WatchHeaderButtons`) | Same |
| `components/common/TouchableItemRouter.tsx` | M8: `(saved)` among the tabs it renders in | A downloaded series' episodes were not drawn in the Downloads tab |
| `components/home/Favorites.tsx` | M8: the six See all pushes say `/favorites/see-all` instead of the `(more)` path | Opens in Watch, where Favorites now lives |
| `components/more/MoreMenu.tsx` | M8: Sessions and Settings pushed by URL | No longer shown; kept working for merges |
| `utils/tabRoutes.test.ts` | M8: favorites and watchlists open in Watch (was: everything in More) | The new routes |
| `app/(auth)/(tabs)/(tv-settings)/index.tsx`, the specs and perf tests importing settings pages, `docs/conventions/performance.md` | Import paths follow the move | Same |
| `translations/en.json` | M8: `tabs.manhwa` removed; `adafin.shell.*` | The shell's text |
| `CLAUDE.md` | M8: the tab groups paragraph; learned fact `hidden-tab-copy-wins-a-duplicate-url` | `CLAUDE.test.ts` pins the tab groups |
| `app/(auth)/(tabs)/(home)/index.tsx` | M9: renders `adafin/home/HomeScreen` on the phone, upstream's `Home` on TV | Home (below) |
| `app/(auth)/(tabs)/(home)/_layout.tsx` | M9: Home's root has no header on the phone either (its other options stay, for the back title) | The featured hero draws the mark, Cast, SyncPlay and the avatar itself; upstream's Downloads button, set from `Home.tsx`, is gone with it |
| `translations/en.json` | M9: `adafin.home.*`, and `adafin.shell.profile*` for the account sheet's profiles row | Home's text |
| `CLAUDE.md`, `.claude/learned-facts/intro-modal-trigger-location.md` | M9: the intro sheet's trigger is in `adafin/home/useHomeLifecycle.ts` on the phone | It moved with Home |
| `app/(auth)/(tabs)/(libraries)/index.tsx` | M10: renders `adafin/watch/WatchScreen` on the phone, upstream's `TVLibraries` on TV (upstream's phone `Libraries` list is no longer drawn) | Watch (below) |
| `components/PlayButton.tsx` | M10: the Chromecast-or-device choice moved, unchanged, into an exported hook `useCastOrDevicePlay` in the same file, which the button calls; a request with no quality casts at the settings' default | Home's Continue and hero ask it the same way (below). On a merge, upstream changes to the old `handleNormalPlayFlow` body land in the hook |
| `components/settings/AppearanceSettings.tsx` | M10: the "Show upcoming on Home" switch removed | The phone's Home has no Upcoming row; TV's Home keeps its own switch in `settings.tv.tsx` |
| `app/(auth)/(account)/settings/plugins/streamystats/page.tsx` | M10: the movie, series and promoted-watchlist recommendation switches removed (their state and save code untouched) | The phone's Home has no Streamystats rows; TV's Home still reads the settings |
| `translations/en.json`, `scripts/i18n-keys.config.json` | M10: `adafin.read.*`, `adafin.watch.*`, Home's menu words; the keys of the removed switches and of the old Manhwa library removed; `adafin.watch.titles_count_one` allow-listed | The new screens' text |
| `CLAUDE.md`, `.claude/learned-facts/flashlist-estimated-layouts-mislead-position.md` | M10: the stale positions FlashList keeps after `initialScrollIndex` | Found behind the "9 pages left" card |
| `components/PlayButton.tsx` | M11: the press flow (resume question, downloaded-copy question, then `useCastOrDevicePlay`) moved, unchanged, into an exported hook `usePlayButtonPress(item, selectedOptions)`, which the button calls | The detail template's own Play button starts playback the same way. On a merge, upstream changes to the button's `onPress`, `startPlayback` or `handleNormalPlayFlow` land in the hook |
| `components/MediaSourceButton.tsx` | M11: the menu's groups (quality, version, audio, subtitles, and the effect that takes the first source) moved, unchanged, into an exported hook `useMediaOptionGroups`, which the button calls | The template's More menu offers the same choices. Upstream changes to the groups land in the hook |
| `components/DownloadItem.tsx` | M11: an optional `renderTrigger` on `DownloadItems` and `DownloadSingleItem`, given the button's state (`none`, `queued`, `downloading`, `done`), its progress and its press; without it the round button draws as before | The template draws Tide's download control over upstream's download sheet and queue |
| `components/PlayInRemoteSession.tsx` | M11: the session list's modal moved, unchanged, into an exported `PlayInRemoteSessionModal({ item, visible, onClose })`, which the button renders | The More menu's "Play on another device" opens it |
| `app/(auth)/(tabs)/(home,libraries,search,more,tv-favorites,tv-watchlists)/items/page.tsx` | M11: renders `DetailItemContent` (`adafin/detail/video/`) instead of `ItemContent` | A film or an episode on the phone gets the detail template; any other item, and TV, still get `ItemContent` |
| `app/(auth)/(tabs)/(home,libraries,search,more,tv-favorites,tv-watchlists)/series/[id].tsx` | M11: the default export is `ShowDetailScreen` on the phone, upstream's page on TV (its code untouched) | The show page on the template; `(saved)/series/[id].tsx` re-exports it, so Downloads follows |
| `components/series/seriesPage.test.tsx`, `components/DownloadItem.test.tsx` | M11: the series page spec renders the template (stubs for its hooks and the show API, a 20 s timeout for the cold import; the backdrop is looked up among hidden elements); specs for `renderTrigger` | The route's new page; the new prop |
| `translations/en.json` | M11: `adafin.detail.*`; `adafin.manhwa.chapter_status.*` and `description_hint` removed with the old series page | The template's text |
| `modules/background-downloader/ios/BackgroundDownloaderModule.swift`, `AdaFin.swift` | M12: a `setAllowsCellularAccess(allowed)` function, kept in UserDefaults (`AdaFinIdentifiers.allowsCellularDefaultsKey`); every task's request gets `allowsCellularAccess`, `allowsExpensiveNetworkAccess` and `allowsConstrainedNetworkAccess` from it. Unset, cellular is allowed, as upstream has it | The one cellular rule for video (Unified Downloads, below). **Needs a native build** |
| `app/_layout.tsx` | M12: renders `DownloadsHubHost` (renders nothing) first inside `DownloadProvider` | The downloads hub's rules (cellular, pauses, failures, smart downloads) run for the life of the app. Not in the tabs layout: specs render that file without the native downloader |
| `hooks/useLeaveWhenGone.ts` | M12: with nothing to go back to, `replace` to Downloads instead of `back()` | The offline show page leaves when its last download goes; as the only page in the stack (a link) that was "GO_BACK was not handled". Test in `hooks/useLeaveWhenGone.test.tsx` |
| `components/video-player/controls/HeaderControls.tsx` | M12: the close button goes to Home when the player has nothing under it | Same GO_BACK error for a player opened from a link or a notification |
| `modules/background-downloader/index.ts`, `src/BackgroundDownloader.types.ts` | M12: `setAllowsCellularAccess(allowed)` on the wrapper, returning whether the build has it (iOS from M12; never Android) | So JS knows whether to keep video off cellular itself |
| `translations/en.json`, `scripts/i18n-keys.config.json` | M12: `adafin.hub.*`, `adafin.design.download_paused` and `download_hint_resume`; the keys of the old chapter Downloads screen and of M8's Videos / Chapters switch removed; three `_one` forms allow-listed | Downloads' text |
| `app/(auth)/(tabs)/(search)/index.tsx` | M13: upstream's page is a named export `SearchPage` (its body untouched); the default export renders `adafin/search/SearchScreen` on the phone and `SearchPage` on TV | Search & Add (below). Upstream changes to the page still land in `SearchPage`, which TV and the perf scenario use |
| `app/(auth)/(tabs)/(search)/_layout.tsx` | M13: Tide's title options on the phone's root; `unstable_settings` anchors the group to `index` off TV (as Watch); `Stack.Screen`s for `requests` and `manhwa/series/[seriesId]` | Your requests opened from the account sheet has Search's root under it and a back button; the two new routes |
| `components/search/SearchPage.perf-test.tsx` | M13: imports the named `SearchPage` | The route's default export is the phone's new page |
| `CLAUDE.md` | M13: the tab groups paragraph says what `(search)` holds | Keep the index true |
| `translations/en.json`, `scripts/i18n-keys.config.json` | M13: `adafin.search.*`, `adafin.shell.in_search`; three `_one` forms allow-listed | Search's text |
| `translations/en.json` | M14: the reader chrome's `adafin.reader.*` keys (chapter steps, page slider, end-of-chapter card, Chapters sheet); `page_position`, `download_options` and `previous_chapter` removed with the old bars | The reader's text |
| `providers/DownloadProvider.tsx` | M15: the context value is memoized and its functions forward to the latest render's (stable identity); `useDownload()` returns `processes` through a getter that subscribes only the components reading it while they render. API unchanged. Spec: `providers/DownloadProvider.test.tsx` (ours) | Idle CPU: every progress event re-rendered every consumer (Polish, below). On an upstream merge, keep the getter defined with `Object.defineProperty`: Babel's spread helper flattens a getter written in an object literal |
| `app/(auth)/(tabs)/_layout.tsx` | M15: Watch, Read and Downloads take `src` PNGs (`assets/icons/material.*.png`, new) instead of `md` names on Android; iOS keeps the SF Symbols | Each `md` icon was rendered to a new PNG on every tab-layout render (Polish, below) |
| `translations/en.json` | M15: `adafin.reader.offline_not_downloaded_message` | The reader offline on a chapter that is not downloaded |
| `CLAUDE.md` | M15: two learned facts in the index | Keep the index true |
| `components/series/seriesPage.test.tsx` | Last sync: stubs `useSeriesRequest` and `useRequestSheet` | The show page's "Request more" reads Seerr and the network, which the spec does not provide |

New files: `FORK.md`, `adafin/identity.ts`, `adafin/languages.ts`, `adafin/scripts/check-fork.ts`,
`modules/background-downloader/ios/AdaFin.swift`, `modules/adafin-file-attributes/` (iOS only), everything else
under `adafin/`, the route files under `app/(auth)/(tabs)/(manhwa)/`, `app/(auth)/(tabs)/(saved)/`, `app/(auth)/(tabs)/(libraries)/favorites/`, `watchlists/` and `titles/`, the account stack's own files (`app/(auth)/(account)/_layout.tsx`, `account.tsx`, `switch-account.tsx`, `download-settings.tsx`), `app/(auth)/manhwa-reader/` and
`app/(auth)/(account)/settings/about/` (the design gallery's among them), `adafin/detail/` (M11), `adafin/search/` and
`app/(auth)/(tabs)/(search)/requests.tsx` and `manhwa/series/[seriesId].tsx` (M13), and the draft
`docs/app-store-listing.md`. The privacy policy and support pages live on adafin.app (repository
adaresa/adafin-site).

## Capabilities and the Manhwa tab

- **Capabilities** (`adafin/capabilities/`). At sign-in, on a server or account switch and on every return to the
  foreground, the app reads `<server>/adafin/v1/capabilities`. Definite answers (a document, or 404 / not JSON /
  unknown schema, meaning video only) are cached in MMKV per server; a network error or 5xx keeps the last one, so
  a bridge restart never hides a tab. The cache is read synchronously at start-up, so a cold start draws the last
  known tabs.
- **Session** (`adafin/manhwa/session/`). When manhwa is offered, the Jellyfin token is exchanged in the background
  for a bridge session. The session ID lives only in the `ManhwaSession` object's private field: never on disk, in
  a log or in an error. Requests carry it as `X-Manhwa-Session` with `credentials: "omit"`, so a cookie never
  travels with it. A 401 triggers one re-exchange shared by every request that failed with it; 502/503/504 and
  network errors are "temporarily unavailable" and retried, never a sign-out. Exchange 403 `profile_not_enabled`
  hides the tab for that profile (remembered per server and user, for the next cold start); any other 403 hides it
  and leaves the decision to Jellyfin's own 401 handling. Every request, covers included, waits for a slot of the
  server's `maxConcurrentRequests` (clamped to 1–6).
- **Sign-out.** No upstream teardown code calls in: sign-out, the session-expiry 401, and account or server
  switches all replace `apiAtom`, and the hook that owns the session (`adafin/useAdaFinSession.ts`, mounted by the
  tabs layout) then posts `/manhwa-auth/logout` and drops it.
- **Routes.** `app/(auth)/(tabs)/(manhwa)/index.tsx` re-exports the Read tab (`adafin/read/`, M10) and
  `manhwa/series/[seriesId].tsx` the series page from `adafin/manhwa/library/`; the chapter downloads live in the
  Downloads tab (M8), and Read's own `manhwa/downloads` route went with its header button in M10. The `manhwa/`
  prefix keeps them off the video tabs' shared `series/[id]` URL. The reader
  is `app/(auth)/manhwa-reader/[bookId].tsx`, outside the tabs like the video player, so it can hide the tab bar and
  the status bar; its layout sets both.

## The reader

`adafin/manhwa/reader/` (app-v1-spec §2.5). Downloaded chapters: see Offline chapters below.

- **Strip.** One `FlashList` of pages, each drawn at the screen's width with the height from the page list
  (`GET <komga>/books/{id}/pages`), so nothing jumps as images arrive; a page without a size starts at 1.4 × width
  and is corrected once decoded. FlashList places pages it has not drawn at an *estimated* height, so the reading
  position is read from the list's own layouts (`getLayout`), never summed from the page sizes, and only from
  layouts it has measured (`isHeightMeasured`): estimated ones showed "13 / 13" when a chapter opened at page 8.
- **Images.** Every page is fetched into expo-image's **disk** cache through the shared limiter (`PageLoader`), then
  drawn from there with `X-Manhwa-Session` in its headers and decoded at display size. The page on screen asks with
  high priority and skips ahead of prefetches (`Limiter` has a high lane and abortable waits); the window is the
  current page, three ahead and one behind; near the end the next chapter's page list and first image are prefetched
  unless the connection is metered. Leaving or backgrounding drops the fetches still waiting.
- **Failures.** expo-image only says a page failed, so the reader then sends one `HEAD` for it through the session:
  that renews a lost session (401), tells an outage (retry over about two minutes, then **Tap to retry**) from a
  removed chapter (404, "This chapter changed on the server") or a refused one (403). Foreground, reconnect and a new
  session retry failed pages. A waiting or failed page repeats its spinner or **Tap to retry** once per screen height:
  webtoon pages run to several screens, and a single one at the top left the rest of the page plain black.
- **Progress** (`adafin/manhwa/progress/`, spec §2.7). The page covering the middle of the screen (or the last page
  once the strip's end shows) is written after it has held for 2 s, and at once on leave, background or chapter
  change, as `PUT <komga>/books/{id}/progression` with `modified` = the read's time. Nothing is written until the
  list has reached the saved page or the user has scrolled, so a failed initial scroll can never overwrite the saved
  place, and opening a finished chapter without scrolling leaves it finished. The queue keeps one entry per book,
  sends oldest first, drops 409 (the server's copy is newer), 400, 403 and 404, and keeps the rest with backoff; it
  flushes on enqueue, on a new session, on foreground and on reconnect (which also re-opens a session an offline
  start left unavailable), and in the background through expo-background-task. Since M4 the queue is on disk (MMKV
  `adafin.manhwa.progress.v1`), so a read made offline survives the app being killed.
- **Resume.** The newer of the queued local read and the server's `readProgress` (`modified` vs `readDate`); a
  finished chapter opens at page 1. The chapter list (usually cached from the series page) carries the server's
  value; the library's resume target stands in when it failed to load.
- No reader metrics are sent (spec Q8).

## Offline chapters

`adafin/manhwa/downloads/` (app-v1-spec §2.6), M4. Separate from upstream's video downloads: no shared database,
module or events.

- **Store.** `<root>/<Jellyfin server ID>/<user ID>/<book ID>/` holds `0001.jpg`… (the server's media type) and
  `manifest.json` (`manifest.ts`). The root is `Library/Application Support/adafin/manhwa` on iOS, out of the Files
  app, and `files/adafin/manhwa` on Android. A chapter downloads into `<book ID>.partial/`; it is committed (manifest
  written synchronously, then one rename over any old copy) only when every page is a non-empty JPEG, PNG, WebP,
  GIF or ISO image. The index is MMKV `adafin.manhwa.downloads.v1` (`downloadIndex.ts`): per account and book, the
  job (queued, downloading, failed with a reason) and the committed copy, either or both.
- **Accounts.** A record's owner is the Jellyfin server's ID plus the user's ID, not the server address, so the
  home/remote address switch never looks like another account. Only the signed-in account's records are shown or
  read. Signed out: none are, and the queue stops; files stay. The same account signing in again sees them. Another
  account signing in deletes the previous account's chapters, files and records (`purgeOtherAccounts`). A user
  record without a server ID downloads nothing rather than risk a key that changes later.
- **Engine** (`engine.ts`). One chapter at a time, oldest queued first, page by page through the same
  `/manhwa/*` gate with `X-Manhwa-Session` (expo-file-system `File.downloadFileAsync` with headers, straight to the
  file). Up to `maxConcurrentRequests` pages at once, each through the shared limiter's new lowest lane (`low`), so
  every reader request (page on screen, then prefetches) goes first. A page already in the partial folder is skipped,
  so a paused, killed or failed chapter resumes. Network errors and 5xx retry with the reader's budget; a 401 renews
  the session once (a `HEAD` through it); 403 and 404 fail the chapter with the reason and **Retry**. A chapter that
  would leave less than 500 MB free fails with "Not enough space"; bulk downloads check that before queueing, from the
  page lists' `sizeBytes`, and show the total first. No network, cellular without permission, no session and **Pause
  all** stop the queue (the running chapter goes back to it) and it starts again on reconnect, foreground, a new
  session or a settings change. A chapter killed mid-download is queued again at the next launch.
- **Network rule.** Cellular and networks the system calls expensive (Low Data Mode) wait for Wi-Fi unless
  **Download on cellular** is on (default off, spec Q5). Queueing on such a network says so and offers the switch.
- **Stale editions.** Each chapter list load compares the server's `fileHash` with the copy's. A changed chapter
  shows "Updated edition" and, on Wi-Fi, downloads again by itself; the old copy stays readable until the new one is
  committed. Online, a stale chapter reads from the server; offline, from the old copy.
- **Reader.** A downloaded chapter reads from disk only (no request budget, no session); a chapter still downloading
  uses the pages it has. Offline, the chapters around it are the downloaded ones, and the series and library screens
  are built from the store (title, saved cover, downloaded chapters) with a banner. The library shows a downloaded
  count on each cover; chapter rows show download, ring, check, retry or "Updated edition".
- **Delete after reading** (off by default): a chapter is deleted once its finished read has reached the server
  (204, or 409 meaning the server already has a newer read), never before.
- **Backup.** The store's root is excluded from iCloud and device backups once per launch through the new
  `modules/adafin-file-attributes` (`NSURLIsExcludedFromBackupKey`); everything below it inherits that. The module is
  optional in JS, so a build without it runs and simply excludes nothing until the next build.

### Background downloads: design, not built

What runs today: downloads go on while the app is in front. When it leaves, JavaScript is suspended within seconds
(iOS) or its timers stop (Android, `android-js-timers-pause-in-background`); a page in flight finishes or fails, and
the queue resumes where it stopped on the next foreground or launch. The progress queue does flush in the background
through expo-background-task (no native change; the system decides when, at least 15 minutes apart).

True background continuation on iOS needs native work, so it is designed here rather than half-built:

1. **iOS 26 and later:** a `BGContinuedProcessingTask` with its own identifier `<bundleId>.manhwa-downloads`, added
   to `BGTaskSchedulerPermittedIdentifiers` by a small config plugin of ours (or beside `.downloads` in
   `plugins/withDownloadLiveActivity.ts`). A new native function `beginContinuedDownloads(title, total)` submits it
   when the user starts a download from the foreground, as `DownloadContinuedProcessingKeeper.swift` does for video;
   JS reports `setProgress(done, total)` per page and `end(success)` when the queue empties. The task's expiration
   handler emits an event; JS then calls `engine.stop()` so the chapter goes back to the queue cleanly. iOS shows
   the system progress UI.
2. **Earlier iOS, or a refused task:** `UIApplication.beginBackgroundTask` around the running chapter (about 30 s),
   ended when the chapter commits or time runs out.
3. **Not used:** a background `URLSession` with one task per page (hundreds of tiny tasks scheduled at the system's
   discretion), and upstream's `background-downloader` (one transfer at a time, global listeners).

The JS side needs no restructuring for it: the engine already stops and resumes per chapter and keeps its pages.

## Tide, the design system (M7)

Direction A of the design brief (`adafin/.notes/native-app/design/design-brief.md` §5) with three borrowings from
Direction B (Kasper, 2026-12-01): B's darker blacks, a featured hero on Home and Read, and Downloads in glass.
Built in `adafin/design/`, with the card model in `adafin/media/`. Screens are not redesigned yet; M8 onward build
on this.

- **Tokens** are plain objects for `style` (`colors.ts`, `type.ts`, `space.ts`, `motion.ts`, `haptics.ts`):
  `adafin/` cannot use classes. Upstream follows through three levers, no screen edited: the Tailwind scales
  (`neutral`, `gray`, `purple`) come from `adafin/design/tailwind-colors.json`, `constants/Colors.ts` reads the
  tokens, and the navigation theme is `TIDE_NAVIGATION_THEME`. `colors.test.ts` pins the scales to the tokens.
- **Colours**: B's canvas (`bg` #07060A) and surfaces (white at 6/11/16% laid on it: #161519, #222125, #2F2E31);
  A's hairlines, text and purple rules. `text3` is #8B8693 instead of A's #77727F so every text token passes
  4.5:1 on bg, surface and surface2; `colors.test.ts` checks that.
- **What that changes on screen today**: page and header backgrounds go from #010101/#121212 to `bg` #07060A;
  every `bg-neutral-*`/`text-neutral-*`/`gray-*` class takes Tide's greys (grouped rows #171717 → #161519,
  `neutral-800` #262626 → #222125, `neutral-500` text #737373 → #8B8693, a little lighter); Seerr status text, badges, request
  cards and sheets use `positive`/`waiting`/`accentText` and the surfaces; detail pages under `ParallaxPage`
  fade into `bg` instead of black. Purple is unchanged (Tailwind's purple-600 is the brand accent already).
  Not changed: the tab bar (`backgroundColor='#121212'` in the tabs layout, rebuilt in M8), anything with a
  hard-coded colour (bottom sheets' `#171717`, `bg-black` on music pages and the player), and TV.
- **Fonts**: no font file. React Native's iOS text renderer maps `fontFamily: "ui-serif"` to New York and
  `"ui-monospace"` to SF Mono (`RCTFontUtils.mm`), in the current build, no native change. Android draws Noto
  Serif and the system monospace. Unlike upstream's `Text`, `TideText` follows Dynamic Type.
- **Cards** render only `CardModel` (`adafin/media/cardModel.ts`): `fromJellyfin` / `unitFromJellyfin` for
  movies, series and episodes, `fromManhwaSeries` / `fromManhwaResume` / `unitFromManhwaChapter` for the
  bridge. A manhwa cover carries its session header and an `admit` function (the request budget) in the image
  model, so the card never asks where an image comes from.
- **Featured hero** (`FeaturedHero`): B's artwork-led header for the top of Home and Read, in A's type (New York
  title, mono eyebrow in `accentText`) and purple (one solid primary button, no gradient or glow). The Adafin mark
  (`AdafinMark`, the master SVG's path) sits top left; round glass buttons top right and beside the action. The
  artwork fades into `bg` with B's gradient. Sample data only; wiring is M9/M10.
- **Glass** (`glass.ts`, `GlassPanel`, `GlassScene`, `GlassIconButton`): no grey fill, a 4.5% white tint over a
  blur, a hairline with a brighter top edge. iOS 26: the system Liquid Glass (`expo-glass-effect`'s `GlassView`);
  earlier iOS: UIKit's ultra-thin dark material (`expo-blur`); Android 12+: expo-blur's RenderEffect blur, which
  needs the view to blur named, so glass sits in a `GlassScene` whose backdrop is a `BlurTargetView`; Reduce
  Transparency (iOS) or no backdrop: solid `surface`. Both packages were already dependencies, so the current
  build has them: no native build. Downloads' pieces in glass: `StorageSummary`, `DownloadQueueRow`, over an
  `AmbientBackdrop` (the artwork, blurred, fading into bg: the colour comes from content, not a purple glow).
- **Gallery**: Settings → About → Design gallery, development builds only (the row is behind `__DEV__`, the route
  redirects in a release build and requires its screen only in development). It shows every component and state
  with made-up artwork, then live cards from the signed-in server.
- **Metro**: NativeWind compiles classes at transform time and Metro's transform cache does not key on
  `tailwind.config.js`. After changing the palette, start Metro with `--clear`; a second Metro on the same machine
  (another worktree) shares the cache in the OS temp folder and can write old colours back into it, so give it its
  own `TEMP`/`TMP` or stop it.

## The tab shell (M8)

Design brief §2 (`adafin/.notes/native-app/design/design-brief.md`), Direction A's bar and account sheet. Code in
`adafin/shell/`. The screens inside the tabs are not redesigned yet (M9 Home, M10 Watch and Read, M12 Downloads).

- **Bar** (phone): Home · Watch · Read · Downloads, and Search as iOS's search tab, last. Watch is the
  `(libraries)` group and Read the `(manhwa)` group, relabelled, so none of their routes moved. Read shows only when
  the server offers manhwa to the profile, as the Manhwa tab did. Outline SF Symbols, filled when selected; the
  selected tab in `accentText`. iOS 26 draws its own glass, earlier iOS the dark chrome material, Android Tide's
  surface with an accent-tinted pill and every label shown. No haptic on tab change (brief §5.4). TV keeps its bar
  as it was (labels, order, colours).
- **Titles**: the tab roots' titles are New York large titles on iOS and larger Noto Serif titles on Android
  (`adafin/shell/tabRootHeader.ts`).
- **Downloads** is the `(saved)` group: `(downloads)` would sort before `(home)` (learned fact
  `shared-route-from-outside-tabs-lands-in-first-group`). Its root shows upstream's video downloads screen as it
  is and, with manhwa, a Videos / Chapters control that switches to the chapter downloads screen (one screen since
  M12). It re-exports
  `items/page` and `series/[id]` from the shared group, which makes them its own: a downloaded movie or series opens
  in Downloads. Pages further in (a person, a collection) open in Home's copy, and a chapter title opens in Read
  (its routes name the `(manhwa)` group). Its header keeps upstream's storage button (the mockup's ⋯), so it has
  no avatar. Home's header Downloads button was removed in M9.
- **Account sheet**: the avatar at the top right of Home, Watch and Read opens `/account`, the root of the
  `(auth)/(account)` stack, a modal over the tabs. It shows the user and server, Switch user or server (the saved
  servers and accounts as the sign-in screen lists them; a saved account is signed in to directly, so the one
  left keeps its saved sign-in; anything else signs out first, after asking), Favorites and Watchlists (opened in
  Watch with its root under them), the custom links, Settings, Downloads settings (video storage, and the
  chapters' cellular and delete-after-reading switches), Sessions (administrators), About and Log out (asked
  first).
- **Why the pages moved instead of being copied.** Native tabs send a route in a hidden group to the initial tab
  and drop the page. A copy of Settings outside the tabs does not help: for one URL, Expo Router prefers the file
  whose groups match where the push comes from, so the hidden `(more)` copy won every push from a tab and every
  link (learned fact `hidden-tab-copy-wins-a-duplicate-url`). So Settings, Sessions and Pair with phone moved to
  `app/(auth)/(account)/` with their URLs: `/settings/...`, `/sessions` and `/companion-login` reach the sheet
  from anywhere, upstream's own pushes included. The stack has no `index`, which would answer `/`. Favorites and
  Watchlists stayed in `(more)` and are re-exported into `(libraries)`, where a duplicate URL is safe: both copies
  are tab groups and `(libraries)` sorts first. `(more)` is a hidden group now; TV's Favorites and Watchlists tabs
  import from it.
- **Offline start**: a launch with no connection (NetInfo: not connected, or nothing reachable) opens on
  Downloads, once per launch, only from Home's root, and only after the tabs' own redirect to Home
  (`adafin/shell/offlineStart.ts`; navigating before it lost to that redirect). Losing the connection later moves
  nobody.

| Before | After M8 |
| --- | --- |
| More tab (`/(auth)/(tabs)/(more)`) | Gone from the bar; the group is hidden, and no URL resolves into it any more |
| `/settings`, `/settings/...`, `/sessions`, `/companion-login` | Same URLs, in the account stack |
| `/(auth)/(tabs)/(more)/favorites`, `.../watchlists`, `.../favorites/see-all` | `/favorites`, `/watchlists`, `/favorites/see-all` in Watch |
| `/(auth)/(tabs)/(more)/settings...` (spelled with the group) | Not routable; nothing in the app uses it any more |
| Library tab, Manhwa tab | Watch, Read; same groups and URLs |
| `/downloads` | Unchanged (upstream's page, inside Home; since M9 nothing on the phone's Home links to it); the Downloads tab is `/(auth)/(tabs)/(saved)` |
| — | `/account`, `/switch-account`, `/download-settings` (new) |

## Home (M9)

Design brief §2, §3, §7 and §8, Direction B's featured hero over Direction A's rows. Code in `adafin/home/`; the
phone's Home route renders it, TV keeps upstream's Home.

- **Rows**, top to bottom: the featured hero, **Continue**, **New for you**, **Recently added**, and the wave
  with "You're up to date". Upstream's optional rows (Upcoming, the plugin's custom sections, Streamystats) were
  drawn under them until M10 dropped them (below). A row with nothing in it is not drawn. The "Because you
  read / watched" row waits for the server's recommendations (S2): `HomeScreen.tsx` marks its place, nothing
  stands in for it.
- **Data** (`useHomeFeed.ts`): every request goes out at once, each its own query under upstream's `home` family,
  so all of them are written to disk and refreshed after playback and on focus as upstream's Home rows were (a
  launch draws the last Home at once). Jellyfin: `/UserItems/Resume`, `/Shows/NextUp` (90-day cutoff), played
  episodes by date played (each show's last activity), films and episodes by date added (`/Items`; Jellyfin's
  `/Items/Latest` asked without a library answered with two series from one library), favourite shows, and the
  views (only waited for when the app hides a library or the user keeps some out of "latest"). The bridge: its
  library, under Home's own `home` key (Read's key polls every minute and is not persisted; Home writes what it
  reads into Read's key too). Manhwa only shows while the Read tab would.
- **The device's merge** (`feed.ts`, pure, `feed.test.ts`): *Continue* mixes episodes and films in progress, the
  next episode of a show whose last one is finished, and manhwa series with a place to resume, by last activity
  (`LastPlayedDate`, the show's newest play for a next up, `lastReadAt`), one card per title. *New for you*:
  Jellyfin has no "following" or "seen", so a show is followed when watched or favourite, and an episode is new
  when it arrived after the show was last watched and within 30 days; manhwa brings the bridge's "N new". Ordered
  by how recently you were into the title. *Recently added*: films and shows by date added, without New for you's
  titles; manhwa has no "added" date in the library yet. *Hero*: the new things in titles you have started, then
  Continue, up to four pages.
- **Taps**: a Continue video resumes in the player at its saved place (`usePlayMedia`, as a top shelf link: the
  default tracks, SyncPlay and the native player handled there); a chapter opens the reader at its page; a long
  press opens the title. The hero's button resumes or plays; its second button follows a show or a film
  (favourite) or downloads a series' new chapters, or its next five unread, through the Read tab's size check.
- **The server feed** (S1): `features.home` in the capability document (`{api, continue, new, hide?}`, parsed in
  `adafin/capabilities/parse.ts`) switches Continue and New for you to the server's order (`serverFeed.ts`; the
  draft contract is in its header). Authenticated as the bridge session is; a failure or an answer slower than
  1.5 s falls back to the device's merge for the session. Nothing serves it yet.
- **Offline**: Home lists the downloaded videos (they play from the file) and the series with downloaded
  chapters (they open in Read), with a way to Downloads; with nothing downloaded, the offline state. A launch
  with no connection still opens Downloads (M8).
- **Account sheet**: a profiles row (`adafin/shell/ProfilesRow.tsx`) shows this server's saved accounts; one
  without a PIN or password is switched to at once, the others go to Switch user.
- `FeaturedHero` now waits for a manhwa cover's slot of the request budget (`useAdmittedSource`, shared with
  `CardImage`).

## Watch and Read (M10)

Design brief §2, §3, §8 (Direction A's shelves, B's hero on Read). Code in `adafin/watch/` and `adafin/read/`;
the phone's Watch route renders `WatchScreen`, `(libraries)/titles/[libraryId].tsx` (new) re-exports
`WatchLibraryScreen`, Read's route re-exports `ReadScreen`. TV keeps upstream's library list; TV has no Read tab.

- **Watch**, under its large title and avatar: chips for **Favorites** (when the user has any), **Watchlists** (Streamystats set
  up and the tab not hidden, as in the account sheet), **Collections** (a box sets library) and **Live TV** (a Live
  TV library), each opening the existing page; **Up next**, the episode in progress or the next one of each show
  being watched (Home's own resume, next up and played-episode queries, so one request feeds both); a **shelf**
  per Movies and Shows library, newest added first, whose header (title, count, chevron) opens that library's
  grid (below); then **More
  libraries** (music, home videos, mixed folders, playlists) as rows into upstream's pages; the wave. Every request
  goes out at once under upstream's persisted `home` family, so Watch draws from disk at launch and refreshes
  after playback. Up next plays as Home's Continue does (Chromecast asked first); a long press opens the show.
- **A library's grid** (`WatchLibraryScreen`, `/titles/[libraryId]` in Watch's stack, titled with the library's
  name, back to Watch): every title of one Movies or Shows library (three columns on a phone, wider cells from the
  larger text sizes), paged, with upstream's sort options (`sortOptionsFor`), order, its filter options
  (`useFilterOptions`), and genre and year filters, each opened in upstream's `FilterSheetContent`; the request is
  upstream's `buildLibraryItemsQuery`. The choices are remembered per library on the device (`gridPrefs.ts`).
  Kasper's call after the first emulator run: no segmented Movies / Shows control on the root, and each shelf opens
  its own library's grid, so there is no all-libraries grid.
- **Upstream's library page** (`(libraries)/[libraryId].tsx`) is no longer reached from the Movies and Shows
  shelves. It is still what opens for the Collections chip (a box sets library), the More libraries rows (home
  videos, music videos, mixed folders, playlists; music has its own pages), any library or playlist card upstream
  draws with `TouchableItemRouter` (its `itemRouter` / `getItemNavigation`), TV's library list and Home rows, and
  links to `/[libraryId]`.
- The header's Favorites button and upstream's display options are gone from the phone's Watch root: Favorites is
  a chip, and the options styled the library list it no longer shows (`WatchHeaderButtons` ignores them, so the
  upstream layout is unchanged). The per-library pages are upstream's, in Tide's palette since M7.
- **Read**: no navigation header; the **featured hero** (Home's, manhwa only: series with new chapters you have
  started first, then what you were reading, with the download button) carries "Read" in the serif and the avatar,
  or a plain title bar when there is nothing to feature. Then **Continue reading** (posters, "Chapter 52 · 49
  pages left"; a tap opens the reader at its page), **New chapters** grouped **Today / This week / Earlier** with
  "N new" (six rows, then See all), and **All series** with a count, a search field and a Last read / Title sort
  (remembered). Offline: the series with chapters on this device. The chapter downloads button left the header:
  the Downloads tab has them.
- **When new chapters came**: the bridge's library lists their numbers but not their time. Read takes it from an
  optional `newAt` on a series (not sent yet; the bridge keeps `new_chapter_at`), else from Komga's `created` date
  of the newest new chapter in the series' chapter list (now parsed as `Chapter.addedAt`), fetched for at most 12
  series, under the key the series page uses. Undated ones are listed under Earlier.
- **Request +**: drawn only once `MANHWA_REQUESTS_READY` is on (M13).

### Home follow-ups (M10)

- **Chromecast**: tapping a video in Continue, Up next or the hero's Play asks "Chromecast / Device" when a
  receiver is connected, through the detail page's own flow (`useCastOrDevicePlay`, above). Offline Home's
  downloaded videos play on the device without asking.
- **Remove from Continue**: a long press on a Continue card (Home) or a Continue reading poster (Read) opens a menu:
  *Go to show / movie / series* and *Remove from Continue*. The title leaves both rows on this device, for this
  user, and keeps its progress; it comes back when its last activity is newer than the one it was hidden at (you
  watch or read further, anywhere). Stored per server and user in MMKV (`home/continueHides.ts`); when the server
  feed offers `features.home.hide` (S1), the hide is also posted there (`{titleKey, key, activityAt}`, draft), and
  the server's feed is expected to leave it out from then on.
- **Optional rows dropped**: Upcoming, the plugin's custom sections and the Streamystats rows are no longer under
  Home on the phone (`HomeExtras.tsx` deleted), and their phone switches are gone (table above). The settings stay:
  TV's Home reads them, and a shows library's page still opens Upcoming.
- **The "9 pages left" card** (page 8) while the reader said 13: on the emulator the card was right. The bridge,
  Komga's chapter list and the reader's own choice all said page 8, and the reader did open there, but FlashList kept
  positions of the pages after page 8 from before its jump to it (above page 8, and stale while scrolling on), and
  the reader's position search took the strip as ordered, so it counted page 13, and would have saved it once you
  scrolled. `pageTops` in `reader/pages.ts` now places every page after the first stale position right after the
  one before it, by its height (spec in `pages.test.ts` with the emulator's layouts). The reader opens at "8 / 17"
  and counts on from there.
- **The newest place** (`manhwa/progress/knownPlaces.ts`), as asked: the reader also keeps the place it writes (one
  per series, after the queue has sent it), and Home's cards, its hero, Continue's order and Read's rows apply the
  reader's rule to the library: the device's read wins when it is at least as new as the series' `lastReadAt`; a
  finished chapter moves on to the next one when the chapter list is cached. A card is right at once after
  reading, before the library refetches.
- **The status bar's backdrop** under Home's and Read's heroes fades in from `FEATURED_HERO_TEXT_REACH`, before
  the hero's title reaches the clock (it started 120 pt too late and the title ran under the clock).

## Detail pages (M11)

Design brief §4.4, Direction A's "Show detail" and "Manhwa detail" frames (one template), with B's blurred artwork
where there is no backdrop. Code in `adafin/detail/`; the manhwa series page
(`adafin/manhwa/library/SeriesDetailScreen.tsx`) is rebuilt on it. TV keeps upstream's pages (`TVSeriesPage`,
`ItemContent.tv`).

- **The template** (`DetailHero`, `DetailPrimary`, `DetailActions`, `DetailOverview`, `UnitsHeader`,
  `useDetailHeader`), top to bottom: the artwork fading into the page with the poster overlapping it (the one
  shadow); the kind marker, the title in New York 28 and one meta line; the primary button with the progress line
  and bar and, for manhwa, the release line; up to four actions, glyph over a word, which become a list from the
  accessibility text sizes; the overview in three lines and "more"; the units under a New York header; extras.
  The navigation bar is transparent over the hero on both platforms (upstream made it so on iOS only), with
  upstream's scrim, and keeps Cast and SyncPlay on the right. Text follows Dynamic Type (`TideText`); images
  appear without a fade under Reduce Motion.
- **Shows** (`ShowDetailScreen`, the phone's `/series/[id]`): Resume or Play names the episode in progress, else
  Jellyfin's Next Up for the show (under upstream's Next up row's key), else upstream's series target
  (`getSeriesPlaybackTarget`, the first unwatched: on `root` that was S1 E1 of a show watched from season 3), and
  starts it through upstream's press flow with the settings' default tracks. "12 of 18 episodes watched" counts episodes with a file. Actions: Download (every episode, upstream's
  sheet), Watched (the show), Favorite, More. Units: the season's episodes as M7 unit rows with upstream's
  download flow behind Tide's control; the season picker is the header's title (upstream's `PlatformDropdown`:
  the system menu on iOS, a sheet on Android), the season's count and download control at its right. The seasons
  and episodes queries are `SeasonPicker`'s, under its keys, and the season on screen is still remembered in its
  `seasonIndexAtom` (`useSeasonEpisodes`). It waits for the Play target before picking a season, so a show opens
  on the season Play starts in. A tap on an episode opens its page, a long press upstream's item sheet (watched,
  unwatched, favourite; offline, delete). Then cast (`ItemPeopleSections`) and similar shows. Offline (from
  Downloads) the page is built from the downloads, as before.
- **Films and episodes** (`VideoItemDetail`, through `DetailItemContent` in `items/page`): Play's choices
  (`usePlayOptions`: quality, version, audio and subtitles from the defaults, a download's pinned tracks offline,
  Jellyfin 12's per-version resume point) are `ItemContent`'s state, moved with the page shell. Actions: Download
  (upstream's sheet), Watched, Favorite, More. An episode's poster opens its show; its units are upstream's "More
  from this season" carousel. A film has no units: its technical details stand in. Then credits, cast,
  collections, similar. Other item types (Live TV programs, music videos, books, folders) keep `ItemContent`.
- **More** (`useVideoMore`, its rules in `menu.ts`): Watch trailer, Go to show, Mark the season watched or
  unwatched, Shuffle, Request more, Add to a watchlist, Play on another device (administrators), then on a film or
  an episode Quality, Version, Audio and Subtitles (on iOS submenus reading "Audio: English").
- **Request more** (a show, upstream's #2406, ported in the last sync): opens Search's request sheet (M13) on the
  show's TMDB id, with the seasons Seerr still lacks. Shown on upstream's rule (`useSeriesRequest`): Seerr signed
  in, online with a connection, the user may request series, and Jellyfin matched the show on TMDB; whether any
  season is left is the sheet's to say. The sheet does not offer "Open in library" for the page it was opened
  from. Upstream instead pushes its Seerr page with `autoRequest`, which TV still does.
- **Episode and season pages**: an episode keeps its own page, on the template (Home, Downloads and the player's
  links land there). Upstream has no season page: a season link opens the show on that season, unchanged.
- **Manhwa**: the cover blurred behind the hero; Resume · Chapter 52 with "page 14 of 63", or Start reading, at
  the device's newest place (`useNewestPlace`, M10's rule); "51 of 53 chapters read" and "2 new · Chapters 53,
  54". Actions: Next 5 (the next five unread with the size check; the control shows the series' downloads) and
  More (all unread, every chapter, remove the read ones: the old header menu). No Read or Favorite action: the
  bridge has neither (brief §1, no dead ends). Chapters as unit rows: the cover on its blurred copy stands in for
  a thumbnail (decision 7), pages, status ("New" in accent, "Read", "N pages left", "Updated edition"), the one
  download control (waiting for Wi-Fi in amber), the chapter's download menu on a long press or the control.
  Newest first or From Ch. 1, remembered (`DETAIL_CHAPTER_ORDER_STORAGE_KEY`); Find a chapter; pull to refresh;
  offline from the downloads with the banner. The reader, its next chapter and offline reading are unchanged.
- **Not carried over**: the show page's Next up card row (the primary button plays that episode); each episode
  row's overview (it is on the episode's page); the Play button tinted from the artwork.

## Unified Downloads (M12)

Design brief §2, §3, §4.5, §6.2–6.3, mockup B's Downloads in Liquid Glass. Code in `adafin/downloads/`. One
Downloads screen and one set of settings over the two engines; neither engine is rewritten.

- **The hub** (`hub.ts`, `model.ts`): a read model and a command facade. Reads come from each engine's own state:
  upstream's in-memory jobs (`processesAtom`), its downloads database and the hub's parked and failed video
  downloads; M4's index, the chapter engine's blocker and live page counts. They become one `HubJob` list
  (`queued`, `downloading` with progress, `paused`, `waitingForWifi`, `failed`, `done`) and one `StoredTitle` list
  (movie, show, manhwa, other), plus storage (video, chapters, free, the device's share). Commands (`pause`,
  `resume`, `cancel`, `retry`, `remove`, `pauseAll`, `resumeAll`, `retryAll`) go to the engine the job or title
  belongs to. The mapping is pure and tested (`model.test.ts`).
- **Pause for video** (`parked.ts`). Upstream's engine has no pause. Parking moves the download's pending record
  into the hub's MMKV store (`adafin.downloads.parked.v1`) and then cancels the native task: with the record gone,
  upstream's handlers ignore the cancellation and leave its subtitles and trickplay sheets, and its launch
  reconciliation never sees it. Resuming saves the record back and re-enqueues it as upstream's reconciliation
  does; the transfer starts again from 0 (neither native module keeps resume data). A download the user starts
  again while parked owns the record from then on. Parked downloads survive the app being killed.
- **Pause for chapters**: a `paused` job state in M4's engine (`pause`, `resume`, `resumeAll`); the queue passes a
  paused chapter by and its pages so far stay. Chapter rows elsewhere show it as queued.
- **Failed video downloads** (`failedVideos.ts`). Upstream shows a failure for a few seconds and forgets it; the
  hub notes it (`adafin.downloads.failed.v1`, 50 at most) so Downloads keeps it, failed, with Retry, until it is
  retried, removed or downloaded again. Retry asks the server for the item and a fresh stream with the first start's
  version, quality and tracks (`videoStart.ts`, shared with smart downloads): the failed start's media source already
  points its subtitles at local files, and its URL may have expired. A failure up to 30 s before the phone leaves
  Wi-Fi (with the rule on) or loses the network is that, not the download: Android's socket breaks before NetInfo
  reports the change. It shows as waiting and starts again by itself once the network allows it.
- **One cellular rule** (`cellular.ts`; decision 8). "Use cellular data" (default off) is M4's setting, stored where
  it was (`adafin.manhwa.download-settings.v1`), and Pause all is its `paused`: both now hold for video too.
  - Native (iOS, from the M12 build): `setAllowsCellularAccess` sets the rule on every URLSession task begun after
    it, queued ones that start after a relaunch included. iOS holds a task that may not use the network it is on
    and runs it when Wi-Fi returns, also while the app is suspended; Downloads shows it as waiting for Wi-Fi. A
    task keeps the rule it began with, so changing the setting on a metered network begins the running ones again.
  - JS guard (Android, whose OkHttp downloader has no such switch, and iOS builds before M12): on a metered network
    with the setting off, video downloads are parked as waiting for Wi-Fi, at their started event or when the
    network changes, and resumed on Wi-Fi, foreground or relaunch. A new download that is parked says so in a
    toast. Android keeps JS and NetInfo running in the background while the download service runs.
- **Flicker guard.** NetInfo can report Wi-Fi as metered for a moment. Parking restarts a video from 0, and Kasper's
  Mr. Robot download did restart at 29%. So the JS guard acts on the Wi-Fi rule only once the network has stayed
  metered for 3 s (`WIFI_GUARD_SETTLE_MS`, `wifiSettled`), and reads the rule from the hook's last state, never from
  a NetInfo request per event. Pause all is not delayed. A metered spell that lasts is acted on at the next network
  event, timer or download progress event.
- **Resume one under Pause all** lifts Pause all and pauses every other download on its own, so the one tapped runs.
- **Speed** (`speed.ts`, `useDownloadRates.ts`): bytes over a 5 s moving window per running job
  (`DOWNLOAD_SPEED_WINDOW_MS`), redrawn every second while something downloads; "2.4 MB/s · 2 min left" under a
  running row, the sum under the Downloading header; none for queued, paused or waiting rows, nor for a transfer
  quiet for a whole window. Chapters get a byte count from their page list's sizes (the engine's progress carries
  `bytes`), so both engines have a speed. A video job that receives bytes counts as downloading whatever upstream's
  status says (a re-enqueued job comes back from a relaunch as queued and keeps that).
- **Smart downloads** (`smart.ts`, `useSmartDownloads.ts`; off by default, `adafin.downloads.smart.v1`). After a
  downloaded unit is finished, it is removed and the next ones after the furthest finished unit are downloaded: 2
  episodes, 5 chapters (brief §3). Specials are left out. Chapters: when a finished read of a downloaded chapter
  reaches the server, the series' list is fetched and the next ones queued through `enqueueChapters` (Wi-Fi rule,
  the engine's 500 MB check). Episodes: a downloaded episode marked watched on this device asks at once; launch,
  foreground and reconnect check each show with downloads against the server at most every 10 minutes (catches one
  watched elsewhere). The next episodes start through upstream's `startBackgroundDownload` with the settings'
  default version, tracks and quality (as a season download), after a free-space check with the same margin.
  Online only, so nothing is removed before its replacement can be fetched.
- **The screen** (`DownloadsScreen.tsx`, the `(saved)` tab root): its own top (New York title, a glass ⋯ menu with
  Downloads settings, Retry failed, Remove watched and read, Remove all), `StorageSummary` with the cellular switch,
  **Downloading** (one queue, running first and failed last; queued chapters of one series share a row, "Chapters
  54–57 · 4 queued"; Pause all or Resume all), and **Ready offline**: films, shows and manhwa on poster cards,
  A to Z, "N new" for downloaded units not started yet, **Edit** to select and remove. Glass on the plain canvas
  (`#07060A`; no artwork wash, Kasper's review): a `GlassScene` with an empty backdrop and `sheen`, a soft light from
  the top of each glass surface (`glass.sheen`) so it does not read as flat grey; solid under Reduce Transparency. A queue
  row's control pauses, resumes or retries on a tap (nothing is lost by it); a long press opens Pause or Resume,
  Retry and Cancel download. Video artwork comes from what upstream saved with the download, then the server.
  Wrapped in `OfflineModeProvider`, as upstream's Downloads was.
- **Titles open in Downloads**: films and shows through the `(saved)` copies of `items/page` and `series/[id]`
  (since M8), manhwa through `(saved)/manhwa/series/[seriesId]` (new) with `offline=true`: Read's page on the M11
  template, built from the downloaded chapters, with "Showing your downloaded chapters." `(manhwa)` sorts before
  `(saved)`, so a push from outside the tabs still opens Read's copy.
- **Settings**: the account sheet's Downloads settings (`DownloadSettings.tsx`) show both engines' storage, Use
  cellular data, Smart downloads, Delete chapters after reading (with manhwa) and Remove all downloads. Upstream's
  video storage bar stays in Settings → Storage.
- **Removed**: M8's Videos / Chapters switch (`adafin/shell/DownloadsTabScreen.tsx`), M4's chapter Downloads screen
  (`adafin/manhwa/downloads/DownloadsScreen.tsx`) and its indicator (`DownloadControls.tsx`). Upstream's
  `/downloads` page stays, unlinked, as M8 left it.

## Search & Add (M13)

Design brief §2 (Search & Add), §3, §4, §7; mockup A's "Search & Add" and "Request sheet". Code in `adafin/search/`.
The phone's Search tab is ours; TV keeps upstream's page and its Seerr screens.

- **One field, two sections.** The header's own search field (upstream's `headerSearchBarOptions`, so iOS 26's search
  tab behaves as before). Results: **Watch** (films and shows ranked together, then **Episodes**, then **More in your
  library**: people, collections, music) and **Read** (the bridge's series). Rows on the shared card model
  (`fromJellyfin`, `fromManhwaSeries`, `CardImage`, `KindMarker` glyphs), six per section, then "Show all". A tap
  opens the M11 page inside the Search tab; a manhwa series through `(search)/manhwa/series/[seriesId]`, which
  re-exports Read's page (as `(saved)` does). Scope chips All · Watch · Read appear only with manhwa.
- **Ordering** (`model.ts`, tested): exact title, prefix, word prefix, contains, every word, anything else the server
  matched; ties keep Jellyfin's own order. Accents, case and punctuation are ignored. Episodes rank by their own
  name, half a step behind by their show's. Read filters the library already on the device: every word must be in the
  title.
- **Fast.** 250 ms debounce (`SEARCH_DEBOUNCE_MS`); every source is its own query, all in parallel (three Jellyfin
  kinds, people, collections and music, Seerr); each takes React Query's abort signal, so a request for text typed
  past is cancelled; the previous answer stays drawn while the next loads (`keepPreviousData`). Only Jellyfin's own
  engine: upstream's Streamystats and Marlin search stay on TV.
- **Start page.** Recent searches (per server and user, `adafin.search.recent.v1`, 8; kept when a result is opened or
  the keyboard's Search key pressed), Your requests (three), and Discover: Seerr's trending, popular and upcoming
  films and shows on poster cards, each row asked as upstream's Discover asks for it. A plain Jellyfin with no recent
  searches gets an empty state.
- **Not in your library.** Seerr's first page for the text, films and shows only, without what the library holds
  (available, or its Jellyfin id among Watch's results; a partly available show stays). Each row has Request or its
  status. Shown under the library's results, and as the whole answer when the library has none.
- **Request sheet** (`RequestSheet.tsx`): poster, "Not in your library" or a status pill, the serif title, a meta line,
  the overview; for a show the seasons (a check per season, Select all / Clear, locked seasons with their status,
  whole-series servers, the season quota); one button: Request / Request N seasons / the status / Open in library.
  Seerr's rules and calls are upstream's (`useSeerrRequestOffer`, `useSeerrSeasonRequest`, `sendSeerrRequest`,
  `seasonQuotaText`); a refusal shows in the sheet with Seerr's reason. "More details" opens upstream's Seerr page
  (cast, ratings, advanced request options, issues, approve and decline), in the tab the sheet was opened in (in
  Search's from a tab without the Seerr routes). Its own `BottomSheetModal` with
  `useSheetOpenState`: upstream's global sheet, closed from inside, dismisses a sheet already down and then never
  presents again (learned fact `bottom-sheet-dismiss-before-present`).
- **Statuses** (`requestStatus.ts`, tested): Requested (pending approval), Approved (being fetched), Partially
  available, Available, Declined, Failed, Blocked, in Tide's tones (neutral, amber, green, red).
- **Your requests** (`RequestsScreen.tsx`, route `(search)/requests`): the user's Seerr requests (`requestedBy`), newest
  first, paged by 20; title and poster from each title's details, as Seerr's own request card reads them (Seerr's detail
  call is slow, so a long list fills in over some seconds). A tap opens the request sheet. Also in the account sheet
  ("Your requests · In Search", only with Seerr signed in).
- **Offline**: a banner, and a search of what is downloaded (both engines, by title), opening in Downloads.
- **Gating** (`gating.ts`, tested): plain Jellyfin → Watch only; manhwa → Read and the chips; Seerr signed in →
  Discover, Not in your library, Your requests; offline → downloads only.
- **Manhwa requests: entry only, not built.** The capability parser reads `features.manhwaRequests` (`{api, base}`,
  API 1). `manhwaRequestsOn` needs that **and** `MANHWA_REQUESTS_BUILT` (false), so Read's **+** (it opens Search on
  Read's results) and Search's `addManhwa` section stay hidden even on a server that offers it: no entry leads to a
  flow that does not exist. No source browsing, no source names (app-v1-spec §4).
- **Search tab press**: re-tapping Search while on it focuses the field; arriving from another tab no longer does
  (upstream focused on both, so the keyboard covered Discover every time).
- **Upstream left in place**: `components/search/*` (TV's page, `SearchTabButtons`, `SearchSortMenu`, skeletons),
  `components/seerr/SeerrIndexPage.tsx`, `components/seerr/discover/*` and `RequestModal.tsx` (TV and upstream's Seerr
  page still use them), and the shared `seerr/*` routes (title, person, company, genre). On the phone nothing reaches
  `SeerrIndexPage`, `SearchTabButtons` or `SearchSortMenu` any more.

## Reader chrome (M14)

Design brief §4.6 (the Reader column), §5, mockup A's "Reader". JS only; the strip, page loading, the page-settle
progress queue and offline reading are M3/M4's, unchanged. Code in `adafin/manhwa/reader/` and `adafin/detail/`.

- **Bars** (`ReaderChrome.tsx`): on top, back, "Chapter 52" in New York 17 over the series, the Chapters button;
  below, the page slider (`PageSlider.tsx`: the page, a 3 pt track with the accent fill and a white thumb, the
  count), then "‹ Ch. 51" and "Ch. 53 ›" around the chapter's download control (the M7 control, its menu as before).
  Both bars are the dark system material with Tide's bg at 72% over it on iOS, Tide's bg at 94% on Android (no blur
  target over the strip), and `surface` under Reduce Transparency, so they read the same over white and black pages.
  A tap on the middle band of the page still shows and hides them, now as a short cross-fade (skipped under Reduce
  Motion); a drag still hides them. Text follows Dynamic Type up to 1.6×. No text or brightness control: the reader
  has none to restyle.
- **Slider**: dragging shows the page under the finger and ticks once per page (the `select` haptic); the strip
  jumps when the finger lifts. The jump counts as the user's move: progress arms and the page is recorded after the
  usual settle, through the same `onPosition`. VoiceOver adjusts it a page at a step ("Page 14 of 63").
- **Hidden-state rail**: a 3 pt mid-grey rail on the right edge, clear of the corners, with a white thumb with a
  dark edge for the position; it takes no touches.
- **End of chapter** (`EndOfChapter.tsx`, rule in `chapterEnd.ts`, tested): "End of chapter 52", then a card with
  the next chapter (its number, pages, Downloaded or Not downloaded) and **Read Chapter 53**; or, when the server's
  list has nothing after it, the wave and "You're caught up". Offline past the last downloaded chapter it says
  "That's your last downloaded chapter" instead: the server may have more. Going on is the reader's own chapter
  change (progress committed first, `router.replace`).
- **Chapters sheet** (`ChaptersSheet.tsx` over `adafin/detail/UnitsSheet.tsx`): the one units sheet the brief
  shares between Chapters and Episodes (no video caller yet: the player's chrome is native). It lists the series
  page's own rows (`adafin/detail/manhwa/ChapterRow.tsx`, moved out of `SeriesDetailScreen` unchanged), from chapter
  1 on, with read / in progress / new, downloaded and the download control; reads still queued on the device show
  as such. It opens on the current chapter, drawn on accentSoft with an accent edge and "Reading · page 14 of 63".
  One detent (88%): gorhom holds a sheet's list at the top while the sheet sits below its highest detent or is still
  moving, which swallowed `initialScrollIndex` and any earlier scroll on the emulator; the list scrolls to the current
  chapter once the sheet reports it has settled (`onChange`).
  A tap jumps there (progress committed first). Offline it lists the downloaded chapters. Its own
  `BottomSheetModal` with `useSheetOpenState`, as the request sheet. `UnitRow` gained `current`.
- **Offline resume** (the M12 leftover; `adafin/manhwa/progress/offlineResume.ts`, tested): offline, the series page
  had no library entry, so it said Start reading. It now resumes from the device's newest place (`useKnownPlaces`,
  queued reads included) or the server progress the downloaded chapters carried, whichever is newer (a tie goes to
  the device): a chapter in progress at its page; after a finished one, the next downloaded chapter; a chapter in
  progress that is not on the device is passed over.

## Polish (M15)

- **Idle CPU, cause 1: download progress re-rendered the app** (`providers/DownloadProvider.tsx`, upstream, above).
  A video download's progress events arrive every 500 ms and replace `processesAtom`. The provider built a new
  context object on every render, `processes` included, so every `useDownload()` consumer re-rendered on each one:
  Home (`useHomeCardContext`, `useHomeLifecycle` and upstream's `useInvalidatePlaybackProgressCache`), Watch's grid,
  show pages and the Downloads hub, all mounted at once because tabs stay mounted. In a dev build that saturated the
  JS thread (about 110% of a core, with the UI thread at 26%) on every screen while a download ran. The context
  is now stable and `processes` subscribes only its readers; the numbers are in the M15 checklist. Measured with a
  Hermes sampling profile over Metro's inspector and `/proc` thread times.
- **The Downloads hub follows progress only while it is on screen** (`adafin/downloads/whileFocused.ts`): video
  jobs and the chapter engine's per-page version are read through focus-gated subscriptions; unfocused, the hub
  holds the last value, and the current one is read at once on focus.
- **Idle CPU, cause 2: tab icons rendered to files** (`app/(auth)/(tabs)/_layout.tsx`, upstream, above). On
  Android, expo-router turns an `md` icon into `unstable_getMaterialSymbolSourceAsync()`, a new promise per render
  that renders the glyph to a new PNG in the cache folder and hands the native bar a new image. 2,767 such files
  had piled up on the emulator in one day. The three icons are static PNGs now, cut from the Material Symbols font
  the app already ships (`@expo-google-fonts/material-symbols`, Apache 2.0), 256 px white on transparent.
- **The reader follows the device's connection** (`adafin/network/`, tested): the manhwa session stays "ready" after
  the connection goes until a request fails, so in airplane mode the reader used the cached server chapter list and
  offered steps and downloads for chapters not on the device. `readsFromServer(access, online)` now decides the
  chapter source; offline, the steps, the Chapters sheet and the end card ("That's your last downloaded chapter")
  use the downloaded chapters, and a chapter that is not downloaded says so instead of loading.
- **Continue follows the newest local progress** (`adafin/manhwa/progress/knownPlaces.ts`, tested): a finished
  chapter moved Continue on only when the series' chapter list was cached, else the library's older target stood.
  The reader now keeps the next chapter (from the server's list, cached or fresh) with each place; without one, the
  finished chapter itself shows ("Chapter 8 · Read", no longer "0 pages left"); a library target already past it
  (by number) keeps its place.
- **Haptics**: finishing a chapter plays `done`, once, not for a chapter opened at its end. Download finished is
  upstream's success haptic (video); chapter downloads stay silent (a batch would buzz per chapter).
- **Dynamic Type**: Android draws `TideIcon`'s glyph as text in a size × size box, and the text scaled with the
  system font, so at 1.5× it was cut off (Home's hero, Search). The glyph is asked for at size / fontScale; icons in
  a line of text (`KindMarker`, `Button`, `Chip`) grow with it through `scaleWithText`, capped like their text.
- **Reduce Motion / Transparency**: audited, nothing to change. Glass falls back to `surface` (`GlassPanel`, the
  reader bars); Reanimated timings follow the system setting; the reader chrome's fade is skipped.
- **Accessibility labels**: the Watchlists "+" header button had none. A uiautomator pass over the five tab roots,
  a show page and the reader finds no other unlabelled control (the detail hero's poster without an action is
  hidden from TalkBack).
- **Not done, for a decision**: card → detail zoom transitions (`Link.AppleZoom` needs `<Link>`, which bypasses
  `useAppRouter`'s offline handling, and is iOS 18 only); player chrome colours (native, below in the M15
  checklist).

## Compliance (App Store, M6)

- **About** (Settings → About, `adafin/about/`): version, the source URL, the Streamyfin credit (the name comes from
  `UPSTREAM_PROJECT` in `adafin/identity.ts`, since `fork:check` rejects "Streamyfin" in en.json), Adafin's MPL-2.0
  text, the GPL notice of the iOS player, every third-party licence, and TMDB's notice and logo (upstream's
  `assets/images/tmdb_logo.svg`, unmodified, as TMDB's API terms ask). Privacy policy and support
  rows appear once `ADAFIN_PRIVACY_POLICY_URL` / `ADAFIN_SUPPORT_URL` are set.
- **Licences are generated** by `bun run licenses` (`adafin/scripts/generate-licenses.ts`) into
  `adafin/about/licenses.generated.json`: the closure of package.json `dependencies` (no dev or optional ones),
  plus `adafin/about/nativeComponents.json` (MPVKit and what it is built from; their texts are in
  `adafin/about/texts/`). `fork:check` fails when the file is stale, so **regenerate it after every dependency
  change, upstream merges included**. On EAS, `eas-build-post-install` runs it again after `pod install` and adds
  every pod from CocoaPods' acknowledgements, so the shipped list names the native libraries too. The JSON is
  about 0.8 MB and is required only when a licence screen opens. Over-inclusive by design: the closure also holds
  build tools that `expo` and `react-native` depend on.
- **When the player changes** (another MPVKit tag, or the LGPL build), update `nativeComponents.json` and the GPL
  notice text (`adafin.about.player_*`).
- **Purpose strings and background modes**: what each one is for, and why some unused ones stay (iOS rejects an
  upload whose binary can call an API without its string), is in the M6 checklist in the planning notes. Keep the
  microphone string even though nothing records: expo-audio contains recording code.
- **Push notifications** use Adafin's own Expo project: `EXPO_PROJECT_ID` (`constants/Notifications.ts`) reads
  `expo.extra.eas.projectId` from the app config. Upstream hard-coded its own project there, which minted Adafin's
  tokens under Streamyfin's project; `fork:check` fails if that ID appears in any file again. The token goes only
  to the signed-in server's companion plugin (`/Streamyfin/device`), which sends through Expo's push API itself.
  Deliveries to an iPhone need an APNs key in the EAS project (`eas credentials`), set up once Apple enrolment is
  done. Local notifications (downloads) need none of this.
- **Files app**: `UIFileSharingEnabled` and `LSSupportsOpeningDocumentsInPlace` are off; they exposed `Documents`
  (downloads and the MMKV store with the saved sign-in) in the Files app. Downloads and the log export (share sheet)
  do not depend on them.

### Features turned off

`adafin/features.ts` holds `ADAFIN_FEATURES`. A feature that is off keeps all of upstream's code; its UI is hidden
and its native module is left out of autolinking (`expo.autolinking.exclude` in package.json), which also drops the
module's config plugin, so its purpose strings and permissions leave the build. Specs run with every flag on
(`test-utils/unitSetup.ts`); `adafin/features.test.tsx` covers the off state.

| Flag | What it hides | To turn it back on |
| --- | --- | --- |
| `tvQrSignIn` | Settings → Log in on TV → Pair with phone (scan a TV's QR code, approve its Quick Connect). `CompanionLoginScreen` requires expo-camera only when on | Set the flag; remove `expo-camera` from `expo.autolinking.exclude` and `android.permission.CAMERA` from `blockedPermissions`; `app.config.ts` then adds the expo-camera plugin with the camera purpose string; `bun run licenses`; new native build |
| `homeWifiSwitching` | Settings → Network → local address on the home Wi-Fi (`LocalNetworkSettings`). `WifiSsidProvider` requires expo-location only when on and otherwise reports location `unavailable`, so `ServerUrlProvider` never switches | Set the flag; remove `expo-location` from `expo.autolinking.exclude` and the two location permissions from `blockedPermissions`; add back `NSLocationWhenInUseUsageDescription` to `ios.infoPlist`, the `com.apple.developer.networking.wifi-info` entitlement, and an `expo-location` plugin entry with `motionUsagePermission: false` and `locationFullAccuracyPermission: false` (it adds "always" strings otherwise, keep them honest); new native build. `modules/wifi-ssid` stays linked meanwhile: it needs no purpose string, and without the entitlement it reads no Wi-Fi name |
- **Privacy manifest**: `ios.privacyManifests` in app.json declares no tracking, no collected data, and the
  required-reason API categories the app and its statically linked pods use (UserDefaults incl. the app group,
  file timestamps, system boot time, disk space). Check the built IPA's privacy report in Xcode
  (Product → Archive → Generate Privacy Report) on the first build.

## Sentry

Removed entirely: no SDK, no DSN, no native crash handler, no consent UI. `utils/sentry.ts` keeps upstream's export
names as no-ops so upstream call sites keep merging. When an upstream change adds a new direct
`@sentry/react-native` import, point it at `@/utils/sentry` (add the function as a no-op if it is new); the fork
check fails until that is done. When upstream changes `utils/sentry.ts`, keep ours.

## Languages

English only. `adafin/languages.ts` holds `SHIPPED_LANGUAGES = ["en"]`; the language picker offers only those, and a
device or stored language outside the list shows English (and asks Jellyfin for English through `Accept-Language`).
Upstream's other catalogues stay in `translations/` so upstream's Crowdin updates merge; they still say "Streamyfin" and are
never shown. To ship another language, rename "Streamyfin" in its values and add it to the list.

The iOS build declares no extra localizations itself (`app.json` has no `locales`), so the App Store should list
English only. Check this on the first built IPA.

## iCloud backup

Videos are saved straight into `Documents` (`new File(Paths.document, …)`), next to MMKV's store
(`Documents/mmkv`), so there is no downloads folder to exclude: excluding `Documents` would also drop settings and
saved logins from backups. Instead the background downloader sets `isExcludedFromBackup` on each video file as it
moves it into place (`AdaFinBackupExclusion` in `AdaFin.swift`). `expo-file-system` 58 has no API for this.

Offline manhwa chapters are excluded through their store's root (Offline chapters, above), with
`modules/adafin-file-attributes`. Not covered yet: trickplay images and subtitles (small, downloaded in the
foreground from JS), music downloads (`providers/AudioStorage`), and video files downloaded before this change; that
module's `excludeFromBackup(uri)` is now there to call for them.

Android: the app's `files/` folder is in Android Auto Backup by default (25 MB quota per app); the manhwa store is
not excluded there yet. That needs backup rules (a config-plugin change) if Android ships.

Unverified until a build runs on a device: download something, then check Settings → General → iPhone Storage /
iCloud → Manage Storage → Backups → Adafin, or inspect the file's resource values from a debug build.

## Repository

The repository is Adafin's own, not a Streamyfin mirror: README, `CONTRIBUTING.md`, `SECURITY.md`, the issue and
PR templates and the CI are ours. Removed: Streamyfin's Copilot instructions, Renovate config, CodeRabbit config,
`crowdin.yml` and `.github/CONTRIBUTING.md`. There are no FUNDING or CODEOWNERS files.

## Icon and artwork

Every icon, the splash and the login screens' logo are Adafin's: a purple (`#9333EA`) shark fin shaped like an A,
on near-black (`#0C0B10`). They are rendered from the master SVGs, which live outside this repository with the
script that builds them (`adafin/.notes/native-app/logo-final/`). The masters carry Recraft's C2PA metadata, which
Recraft's terms say stays in the delivered asset; the SVGs here keep it, PNG renders carry none.

| Slot | File | Size |
| --- | --- | --- |
| iOS icon (Liquid Glass; Xcode derives the dark, tinted and pre-iOS 26 renditions) | `assets/images/icon-ios.icon` | mark layer on a 1024 canvas, `#0C0B10` fill |
| Root icon (Android legacy launcher, web) | `assets/images/icon.png` | 1024, opaque |
| Android adaptive foreground, monochrome | `assets/images/adaptive-icon-foreground.png`, `adaptive-icon-monochrome.png` | 1024, mark inside the 66 dp safe circle; background `#0C0B10` |
| Splash | `assets/images/splash-icon.png` | 1024, same safe circle (Android 12 masks the splash icon); `imageWidth` 200, background `#0C0B10` |
| Android notification icon | `assets/images/notification.png` | 96, white on transparent |
| tvOS icons and top shelf | `assets/images/icon-tvos*.png` | Apple's sizes, opaque |
| Login screens' logo | `assets/images/adafin-mark.svg` | the master mark, unchanged |

The icon Jellyfin's dashboard shows for Adafin sessions is `https://adafin.app/assets/icon-512.png`
(`ADAFIN_CLIENT_ICON_URL`).

CI keeps what checks our code and runs without secrets, on pushes and pull requests to `main`:

| Workflow | What it runs |
| --- | --- |
| `linting.yml` | Typecheck, Biome (`lint`, `check`, `format`), unit tests, the bench's tests, `i18n:check`, `fork:check`; Expo Doctor (non-blocking); GitHub dependency review on pull requests |
| `check-lockfile.yml` | `bun.lock` matches `package.json`; the patches in `patches/` still apply |
| `native-tests.yml` | When native code changes: the Android modules' JUnit tests and the standalone Swift checks (macOS runner) |
| `ci-codeql.yml` | CodeQL (JavaScript/TypeScript and Actions), also nightly |
| `trivy-scan.yml` | Trivy filesystem scan to code scanning, after merges and weekly |

Removed, with what they did: `build-apps.yml` (unsigned and signed iOS, tvOS and Android builds, repacked by
fingerprint, with the `repack` and `refresh-pr-comment` actions and `artifact-comment.yml`); `release.yml` (EAS
build and store submit); `e2e-tier1-android.yml` (Maestro Cast smoke flow on an Android emulator); `perf.yml`,
`perf-comment.yml`, `plugin-parity.yml`, `plugin-parity-comment.yml` (PR comments about Reassure and the Streamyfin
plugin); `pr-title.yml`, `pr-title-comment.yml` (Conventional Commits titles); `notification.yml` (Discord);
`crowdin.yml` (translation sync); `conflict.yml`, `detect-duplicate.yml`, `update-issue-form.yml` (issue and PR
bots); `seerr-spec.yml` (weekly Seerr API type refresh PR). The scripts only they ran stay, unused, so upstream
changes to them still merge: `scripts/ci/`, `scripts/detect-duplicate-issue.ts`, `scripts/update-issue-form.mjs`,
`scripts/plugin-parity.ts`, `scripts/reassure-report.ts`, `scripts/reassure-baseline.ts`.

## Last upstream sync

The final sync, 2026-12-02 (step 1 of the lean-down plan): upstream `develop` from `eb09110` to `1207d793`,
seven commits, ported by hand or cherry-picked into one change.

| Upstream commit | Taken | Why |
| --- | --- | --- |
| `c7b32707` fix(home): reset section load tracking on key changes and refresh | Skipped | Only upstream's phone `HomeMobile` passes `onLoaded`, and no route renders it now (the phone's Home is `adafin/home`, TV's is `Home.tv.tsx`). Our Home has no load-order gating: every row is its own query |
| `b4a8792f` perf(player): deliver sidecar subtitles in the background | Ported (cherry-pick, no conflicts) | Upstream files we never changed. Its Kotlin side (`ExoPlayerEngine.kt`, `SidecarCueTrack.kt`) needs the next native build |
| `c6e3f146` feat(seerr): request missing seasons from a library series page | Ported, and fitted to our pages | Upstream's code as it is (TV's series page, its Seerr page's `autoRequest`, the Seerr routes in `NestedTabPageStack`). The phone's show page (M11) offers it as "Request more" in its More menu, opening the request sheet (M13) in place of upstream's push to its Seerr page (Detail pages, below). Conflicts: kept ours in the tabs layout (More is hidden, so upstream's `testID` on it was dropped), the `(search)` layout (its four Seerr screens now come from `NestedTabPageStack`) and `IntroSheet.tsx` (upstream's `testID` and `accessible` taken) |
| `f1d9f424` refactor(tv): drop leftovers of the glass-poster removal | Ported (cherry-pick) | `modules/glass-poster` removed; its glass effect was already hard-off. Conflict in `CLAUDE.md`'s module list, kept ours without the module |
| `3025aae3` fix(ci): stop Seerr spec refresh failing on pre-commit | Partly | `seerr-spec.yml` is not ours. Its `lint-staged` change in `package.json` (`--no-errors-on-unmatched` on JSON) is taken: our husky pre-commit runs it too |
| `f74e722b` chore(ci): run the iOS Swift checks on the xcode-27 runner | Skipped | `xcode-27` is upstream's runner label, and its test pins the runner to `build-apps.yml`, which we removed; our `native-tests.yml` stays on `macos-26` |
| `1207d793` ci(perf): harden Reassure reporting and baseline comparisons | Skipped | `perf.yml` and `perf-comment.yml` are not ours |

## Watching upstream

There are no more merges: our tidying rewrites upstream files, so a merge would no longer apply. Instead, read
what lands on upstream `develop` (`git fetch upstream`, `git log <last seen>..upstream/develop`) and port the
fixes worth having by hand, into our code as it is now. A port is an ordinary change: it says which upstream
commit it ports, keeps upstream's tests where they still fit, and needs no ledger row. New upstream workflows,
bots and repository files are not taken. After a port, search it for user-visible "Streamyfin" text outside
`en.json` and for hard-coded bundle identifiers in `modules/*/ios`.

## First build

Needs Kasper's Apple developer membership and an Expo account; nothing here has been run.

1. `bunx eas-cli login`, then `bunx eas-cli init` in this repository. Because `app.config.ts` is dynamic, the CLI
   prints the values instead of writing them: put `"owner": "<expo account>"` and
   `"extra": { "eas": { "projectId": "<id>" } }` into `app.json`.
2. `bunx eas-cli device:create` and register the iPhone.
3. `bunx eas-cli build --profile development --platform ios`. EAS asks to sign in to Apple and creates the
   distribution certificate and an ad hoc profile for `com.kvaus.adafin`, plus the Live Activity extension
   `com.kvaus.adafin.downloadactivity` and the App Group `group.com.kvaus.adafin.downloads`.
4. Install from the build page, then `bun run start` on Windows and open the project from the development build.
5. Later, for TestFlight and the App Store: set `ios.appleTeamId`, create the App Store Connect app and put its
   `ascAppId` (and `appleTeamId`) under `eas.json` `submit.production.ios`.
