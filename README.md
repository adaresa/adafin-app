# Adafin

Adafin is an iPhone app for your own [Jellyfin](https://jellyfin.org) server: movies, shows and
manhwa in one place, with downloads for when you are offline.

It is early and in development. There is no App Store release yet.

Website: [adafin.app](https://adafin.app)

## Building and running

Adafin is an [Expo](https://expo.dev) app (SDK 58, React Native) and uses
[Bun](https://bun.sh) only: not npm, yarn or npx.

```bash
bun i
bun run prebuild    # generates the native projects
bun run ios         # builds and runs on a simulator or a connected iPhone (needs a Mac with Xcode)
```

Without a Mac, make an Expo development build with EAS and run `bun run start` to serve the
JavaScript to it:

1. `bunx eas-cli login`, then `bunx eas-cli init`. `app.config.ts` is dynamic, so the CLI prints
   the values instead of writing them: put `owner` and `extra.eas.projectId` into `app.json`.
2. `bunx eas-cli device:create` to register the iPhone.
3. `bunx eas-cli build --profile development --platform ios`, install the build, then
   `bun run start` and open the project from it.

### Over-the-air updates

EAS builds of the `preview` and `production` profiles take JavaScript and asset updates from
their EAS Update channel. They check when the app starts and when it comes back to the
foreground, download in the background and run the update from the next cold start (the account
sheet offers a restart once one is ready). Settings → About shows the running update. Development
builds, TV profiles and local builds have no channel and never check.

```bash
bun run update:preview --message "What changed"      # both platforms, to the preview channel
bun run update:production --message "What changed"
```

The scripts set the same `EXPO_PUBLIC_*` values as the build profile, which Metro inlines into
the bundle. An update reaches only builds whose native fingerprint (`runtimeVersion` policy
`fingerprint`) matches the tree it was published from. Anything that changes the fingerprint
needs a new build: a native dependency added, removed or upgraded, a local module in `modules/`,
a config plugin or `plugins/`, `app.json` or `app.config.ts`, `eas.json`, `patches/`, `targets/`,
`.eas/build` or the Expo SDK. `bunx eas-cli fingerprint:compare` shows what differs from a build.

Before a pull request, run `bun run test`: typecheck, unit tests, the end-to-end bench's tests
(they need Python 3.11 or later), lint, format, the i18n check, the guards (`bun run guards`) and
Expo Doctor. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Where things are

- `app/`: the routes, by file with Expo Router; each screen's code lives in `features/`.
- `features/<area>/`: one folder per part of the app (home, watch, manhwa, detail, downloads,
  search, seerr, player, music, casting, syncplay, settings, sign-in, shell, about).
- `design/`: Tide, the design system.
- `components/`, `hooks/`, `utils/`, `constants/`, `providers/`: code shared by several areas,
  and the provider stack.
- `modules/`: the local native modules.

## Licence and credits

Adafin is published under the [Mozilla Public License 2.0](LICENSE.txt). On iPhone it plays
video with MPVKit, which is GPL-3.0; Settings → About in the app explains what that means for
the app as a whole and lists every third-party licence.

Adafin is built on [Streamyfin](https://github.com/streamyfin/streamyfin), an open-source
Jellyfin client by Fredrik Burmester and its contributors, also under the MPL-2.0. Most of
the video side of this app is their work. Files that came from Streamyfin keep their MPL-2.0
terms, and their source stays available here.

Adafin is a hard fork: it no longer merges from Streamyfin. It started from Streamyfin's
`develop` branch at `eb09110` and took its last changes up to `1207d793`. Fixes that land
upstream since are ported by hand, each naming the upstream commit it ports.

Adafin is not affiliated with or endorsed by the Jellyfin or Streamyfin projects.
