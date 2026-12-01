# AdaFin fork notes

AdaFin is an iPhone client for a user's own Jellyfin server. It is based on the open-source
[Streamyfin](https://github.com/streamyfin/streamyfin) (MPL-2.0) and is not affiliated with it. This file lists
every upstream file AdaFin changes and why, so each upstream merge can be checked against it. Update it in the
same change as the code.

## Rules

- **Base.** Upstream `develop` at `eb09110` (2026-11-30), not the release tag `v0.55.2`. That tag (2026-10-09) is
  still Expo SDK 57 and React Native tvOS 0.86, and is 142 commits behind; the app is planned on SDK 58, and
  upstream CI built a green iOS IPA at `eb09110`. From here on, merge upstream **release tags** only (below).
- **Rename only what users see and the app's identity.** Leave "Streamyfin" in comments, type names, file and
  target names, storage keys, log subsystems and other internal identifiers. Renaming those would make every
  upstream merge conflict.
- **Our code lives in `adafin/`.** Upstream files get the smallest change that calls into it, marked `AdaFin:`
  where the reason is not obvious.
- **`bun run fork:check`** (`adafin/scripts/check-fork.ts`, also in CI through `.github/workflows/linting.yml`)
  fails on any `@sentry` import, require or mock; on "Streamyfin" in `translations/en.json` values or in
  `app.json` `ios.infoPlist` strings; on upstream's identity values in `app.json` and `eas.json`; and on a
  `@react-navigation/*` import in our code (`adafin/`, the Manhwa routes), and on `className` in `adafin/`:
  NativeWind 2 compiles classes only under `tailwind.config.js`'s `content` (`app/`, `components/`) and drops
  them elsewhere without a warning, so our components use `style`. expo-router 58 bundles its own copy of
  React Navigation, so hooks such as `useIsFocused` must come from `expo-router`: the package's copy finds no
  navigator and throws on render.

## Upstream files touched

| File | Change | Why |
| --- | --- | --- |
| `app.json` | `name` AdaFin, `slug` and `scheme` `adafin`, `ios.bundleIdentifier` and `android.package` `com.kvaus.adafin`; location purpose string says AdaFin; removed `ios.appleTeamId`, `owner`, `extra.eas.projectId`, `updates`, the `@sentry/react-native/expo` plugin and `android.googleServicesFile` | Identity; no upstream accounts; Sentry removed. Upstream's `google-services.json` is registered for upstream's Android package, so the Google Services Gradle step would fail under ours |
| `eas.json` | Removed `submit.*.ios.appleTeamId` and `ascAppId` | Upstream's Apple team and App Store app |
| `app.config.ts` | Camera purpose string says AdaFin; removed the Sentry upload switch; `TODO(eas init)` note | Identity; Sentry removed |
| `package.json`, `bun.lock` | Removed `@sentry/react-native` (and `@sentry/cli` from `trustedDependencies`, the `expo.install.exclude` entry); added the `fork:check` script and put it in `bun run test` | Sentry removed |
| `metro.config.js` | `getDefaultConfig` from `expo/metro-config` instead of Sentry's wrapper | Sentry removed |
| `tsconfig.json` | `adafin/**/*` in `include` | Our code is type-checked |
| `.github/workflows/linting.yml` | `fork:check` in the matrix | CI runs the fork check |
| `utils/sentry.ts` | Replaced by no-op exports with the same names (`captureException`, `withScope`, `addBreadcrumb`, `initializeSentryIfConsented`, `wrapRootIfSentryEnabled`, `applySentryConsent`, `sentryDebugInDev`), plus upstream's pure `scrubDeep` | Upstream call sites (`app/_layout.tsx` among them) stay unchanged and merge cleanly. Keep ours when upstream changes this file |
| `components/RouteErrorBoundary.tsx`, `utils/log.tsx`, `utils/reportDataError.ts` | `import * as Sentry from "@/utils/sentry"` instead of the SDK | Same calls, now no-ops |
| `components/settings/PluginSettings.tsx`, `components/IntroSheet.tsx`, `app/(auth)/(tabs)/(more)/settings.tv.tsx` | Removed the crash-report switch, the intro sheet's crash-report block and the dev-only "send test error" button | No crash reporting to consent to. The `sentryEnabled` setting stays in `utils/atoms/settings.ts`, unused, to keep that file merging |
| `test-utils/sentry.ts`, `test-utils/unitSetup.ts`, `components/RouteErrorBoundary.test.tsx`, `utils/log.test.ts`, `utils/reportDataError.test.ts`, `hooks/useAwaitedTitles.test.tsx`, `hooks/useMyNotifications.test.tsx` | Mock `@/utils/sentry` instead of the SDK | Upstream's assertions about what would be reported still run |
| `utils/sentry.test.ts`, `constants/Sentry.test.ts` | Deleted | They test SDK start-up and pin upstream's bundle identifier |
| `utils/atoms/api.ts`, `providers/JellyfinProvider.tsx` (×2) | Client name from `ADAFIN_CLIENT_NAME` (`adafin/identity.ts`) | Jellyfin records sessions and devices as `AdaFin`. Server-side policy matches the name exactly |
| `providers/WebSocketProvider.tsx` | `AppStoreUrl` and `IconUrl` from `adafin/identity.ts` (unset for now) | Upstream's App Store listing and badge |
| `hooks/useWikidataAwards.ts` | Wikidata `User-Agent` is `AdaFin (<source URL>)` | Wikimedia asks clients to identify themselves |
| `translations/en.json` | Eight values say AdaFin instead of Streamyfin (one now says "companion plugin"); removed the four crash-report keys | User-visible text. Key names such as `welcome_to_streamyfin` stay |
| `components/login/Login.tsx`, `components/login/TVServerSelectionScreen.tsx` | Heading says AdaFin | User-visible text |
| `i18n.ts`, `app/_layout.tsx` | Language offered and followed goes through `adafin/languages.ts` | English only for now (below) |
| `modules/background-downloader/ios/BackgroundDownloaderModule.swift`, `BackgroundDownloaderAppDelegate.swift`, `DownloadContinuedProcessingKeeper.swift` | URLSession and BG task identifiers from `AdaFinIdentifiers` (in the new `AdaFin.swift` next to them); each finished download is excluded from backup | Background downloads keep working under our bundle ID; backup (below) |
| `targets/StreamyfinDownloadActivity/Info.plist` | `CFBundleDisplayName` "AdaFin Downloads" | User-visible name of the Live Activity extension |
| `app/(auth)/(tabs)/_layout.tsx` | Calls `useAdaFinSession()` and adds a `(manhwa)` `NativeTabs.Trigger`, hidden on TV and unless the server offers manhwa to this profile | The Manhwa tab (below) |
| `utils/atoms/settings.ts` | `effectiveSettingsAtom` passes its result through `withCapabilitySeerrUrl` | The server's advertised Seerr URL fills the setting when neither the plugin nor the user set one |
| `components/seerr/SeerrAutoLogin.tsx` | Treats the advertised Seerr URL like a plugin-supplied one | So upstream's Quick Connect sign-in to Seerr runs for it |
| `translations/en.json` | `tabs.manhwa` and the `adafin.*` keys | Manhwa tab text |
| `scripts/i18n-keys.config.json` | `adafin` in `srcDirs`; `adafin.manhwa.chapters_read_one` allow-listed (a plural form the checker cannot see) | The i18n check reads our code |
| `CLAUDE.md` | `(manhwa)` in the tab groups, and where the reader route lives | `CLAUDE.test.ts` pins the list |
| `app/_layout.tsx` | A `Stack.Screen` for `(auth)/manhwa-reader` with no header, beside the player's | The reader is full screen above the tabs (below) |

New files: `FORK.md`, `adafin/identity.ts`, `adafin/languages.ts`, `adafin/scripts/check-fork.ts`,
`modules/background-downloader/ios/AdaFin.swift`, everything else under `adafin/`, and the route files under
`app/(auth)/(tabs)/(manhwa)/` and `app/(auth)/manhwa-reader/`.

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
- **Routes.** `app/(auth)/(tabs)/(manhwa)/index.tsx` and `manhwa/series/[seriesId].tsx` re-export screens from
  `adafin/manhwa/library/`. The `manhwa/` prefix keeps them off the video tabs' shared `series/[id]` URL. The reader
  is `app/(auth)/manhwa-reader/[bookId].tsx`, outside the tabs like the video player, so it can hide the tab bar and
  the status bar; its layout sets both.

## The reader

`adafin/manhwa/reader/` (app-v1-spec §2.5), online only until M4.

- **Strip.** One `FlashList` of pages, each drawn at the screen's width with the height from the page list
  (`GET <komga>/books/{id}/pages`), so nothing jumps as images arrive; a page without a size starts at 1.4 × width
  and is corrected once decoded. FlashList places pages it has not drawn at an *estimated* height, so the reading
  position is read from the list's own layouts (`getLayout`), never summed from the page sizes.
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
  flushes on enqueue, on a new session, on foreground and on reconnect. M3's queue is in memory; M4 gives the same
  `ProgressStore` interface an MMKV store and a background flush.
- **Resume.** The newer of the queued local read and the server's `readProgress` (`modified` vs `readDate`); a
  finished chapter opens at page 1. The chapter list (usually cached from the series page) carries the server's
  value; the library's resume target stands in when it failed to load.
- No reader metrics are sent (spec Q8).

## Sentry

Removed entirely: no SDK, no DSN, no native crash handler, no consent UI. `utils/sentry.ts` keeps upstream's export
names as no-ops so upstream call sites keep merging. When an upstream change adds a new direct
`@sentry/react-native` import, point it at `@/utils/sentry` (add the function as a no-op if it is new); the fork
check fails until that is done. When upstream changes `utils/sentry.ts`, keep ours.

## Languages

English only. `adafin/languages.ts` holds `SHIPPED_LANGUAGES = ["en"]`; the language picker offers only those, and a
device or stored language outside the list shows English (and asks Jellyfin for English through `Accept-Language`).
Upstream's other catalogues stay in `translations/` so Crowdin updates merge; they still say "Streamyfin" and are
never shown. To ship another language, rename "Streamyfin" in its values and add it to the list.

The iOS build declares no extra localizations itself (`app.json` has no `locales`), so the App Store should list
English only. Check this on the first built IPA.

## iCloud backup

Videos are saved straight into `Documents` (`new File(Paths.document, …)`), next to MMKV's store
(`Documents/mmkv`), so there is no downloads folder to exclude: excluding `Documents` would also drop settings and
saved logins from backups. Instead the background downloader sets `isExcludedFromBackup` on each video file as it
moves it into place (`AdaFinBackupExclusion` in `AdaFin.swift`). `expo-file-system` 58 has no API for this.

Not covered yet: trickplay images and subtitles (small, downloaded in the foreground from JS), music downloads
(`providers/AudioStorage`), and files downloaded before this change. Covering them needs a JS-callable function,
which the manhwa download store will need anyway (planned `modules/adafin-file-attributes`).

Unverified until a build runs on a device: download something, then check Settings → General → iPhone Storage /
iCloud → Manage Storage → Backups → AdaFin, or inspect the file's resource values from a debug build.

## Syncing upstream

Merge upstream release tags, not `develop` or `main`:

```sh
git fetch upstream --tags
git switch -c adafin/sync-vX.Y.Z main
git merge vX.Y.Z
# Resolve conflicts against this file. Expect package.json, bun.lock, translations/en.json, app.json,
# providers/JellyfinProvider.tsx and app/_layout.tsx. Keep ours for utils/sentry.ts.
bun install
bun run typecheck && bun run check && bun run i18n:check && bun run fork:check && bun run test:unit
```

Then a development build on a real device: sign in, play, download, and the Manhwa tab once it exists. Search the
merge for new user-visible "Streamyfin" text outside `en.json` (the fork check covers only `en.json` and the
`app.json` purpose strings) and for new hard-coded bundle identifiers in `modules/*/ios`.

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
