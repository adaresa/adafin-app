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
  `app.json` `ios.infoPlist` strings; and on upstream's identity values in `app.json` and `eas.json`.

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

New files: `FORK.md`, `adafin/identity.ts`, `adafin/languages.ts`, `adafin/scripts/check-fork.ts`,
`modules/background-downloader/ios/AdaFin.swift`.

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
