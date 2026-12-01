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
JavaScript to it. [FORK.md](FORK.md) ("First build") has the steps.

Before a pull request, run `bun run test`: typecheck, unit tests, lint, format, the i18n and
fork checks, and Expo Doctor. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Where things are

- [FORK.md](FORK.md): what Adafin changes in the code it is based on, and why.
- [CLAUDE.md](CLAUDE.md): a map of the code and its conventions.
- `adafin/`: Adafin's own code (the manhwa library, reader and offline chapters, About).

## Licence and credits

Adafin is published under the [Mozilla Public License 2.0](LICENSE.txt). On iPhone it plays
video with MPVKit, which is GPL-3.0; Settings → About in the app explains what that means for
the app as a whole and lists every third-party licence.

Adafin is built on [Streamyfin](https://github.com/streamyfin/streamyfin), an open-source
Jellyfin client by Fredrik Burmester and its contributors, also under the MPL-2.0. Most of
the video side of this app is their work.

The app icon is still Streamyfin's for now; Adafin's own is being designed.

Adafin is not affiliated with or endorsed by the Jellyfin or Streamyfin projects.
