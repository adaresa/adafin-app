# Flow tests

The app's main flows (sign-in, Home, the libraries, playback, downloads and offline
play, the manhwa reader and offline reading, and Seerr requests) run against a local copy of the server stack: the
production images of Jellyfin, Komga, Seerr and Caddy, the manhwa bridge copied from
the server repository, and the Adafin Jellyfin plugin built from its own repository.

```sh
bun run e2e:flows:up     # reset and seed the server, about 30 s
bun run test:flows       # the flow tests, *.flow-test.ts(x), about 35 s
bun run e2e:flows:down   # stop it and remove its volumes
```

`e2e:flows:up` always starts from nothing, so it is also the reset. It needs Docker
Desktop, FFmpeg, Python 3.11+ and the .NET SDK. It finds the bridge in a checkout of the
server repository named `adafin` beside this one or one of its parents (or
`ADAFIN_SERVER_REPO`), and the plugin in a checkout of `jellyfin-plugin-adafin` found the
same way (or `ADAFIN_PLUGIN_REPO`); it builds the plugin with `dotnet publish` and copies
it into Jellyfin before its first start. The tests read `.state/server.json`, which the
seed writes: addresses, the test accounts and the ids of what it holds.

## The server

| Address | What |
| --- | --- |
| `http://127.0.0.1:18400` | The app's server: Jellyfin behind Caddy, with the bridge's capability document (manhwa api 1), the bridge and Komga's gate, routed as in production (`Caddyfile`) |
| `http://127.0.0.1:18402` | The same, with the plugin's capability document: manhwa api 2 from the plugin over Jellyfin's Books library, api 1 still offered beside it |
| `http://127.0.0.1:18401` | The same Jellyfin as a stock server, video only: `/adafin/*` answers 404 |
| `http://127.0.0.1:18455` | Seerr, onboarded against that Jellyfin |
| `http://127.0.0.1:18425` | Komga directly, for the seed only |

The Android emulator reaches them at `10.0.2.2`; the front rewrites that origin for the
bridge. Ports move with `FLOWS_PORT`, `FLOWS_API2_PORT`, `FLOWS_JELLYFIN_PORT`,
`FLOWS_SEERR_PORT` and `FLOWS_KOMGA_PORT`.

It holds two films, a show with three episodes and a manhwa series with three chapters,
all generated test patterns. Komga and Jellyfin's Books library read the same chapter
files; each chapter's second page is tall, so api 2 cuts it into tiles (four pages, five
tiles). The manhwa flow runs once over each api (`flowManhwaApis()` in
`test-utils/flows/manhwa.ts`). Jellyfin keeps a resume point from 5 s on
(`MinResumeDurationSeconds`, 300 s by default, which the short clips would never reach).
The bridge lets in the Jellyfin profile `root` only, so
`root` is the reader; `viewer` is a profile the bridge refuses. Passwords are in
`server.py`: throwaway values of this stack.

## Writing a flow test

Name it `*.flow-test.tsx` next to the code it covers. The app's code runs whole: only
native code, storage and the keychain are doubles (`test-utils/flows/setup.ts`). Start
signed in with `renderSignedIn` (`test-utils/flows/app.tsx`), set what another device
would have left with `test-utils/flows/session.ts` and `manhwa.ts`, and leave the server
as you found it: the files share one server and run one at a time.

The phone around the app is made of doubles, each in `test-utils/flows/`:

| Double | What it stands for |
| --- | --- |
| `network.ts` | The phone's connection: NetInfo, a switch that takes it away (`network.goOffline()`), and the cookies the phone's HTTP stack keeps per server, which Seerr's session needs. The test's own reads (`testerFetch`) always get through. |
| `player.tsx` | The native video view: it records what it was given and plays on when told (`fakePlayer.playTo(seconds)`), with the clock moved on to match. |
| `downloader.ts` | The background downloader: each transfer is fetched over the phone's network onto the disk. |
| `fileSystem.ts` | expo-file-system, in memory, with what was written kept for the test to read (`disk`). |
| `images.ts` | expo-image's disk cache: `Image.prefetch` fetches each page with its headers. |
| `route.ts` | expo-router: the route's params, where a press went, leaving with back, and the header's search field. |

Wait for what the server records with `onServer` (`server.ts`), not `waitFor`: an
asynchronous `waitFor` wraps each try in `act`, and renders overlap. Await every
`unmount()`: in React Native Testing Library 14 it returns a promise. End a session on the
server only once the app's requests are answered (`network.idle()`, which `startSignedIn`'s
`end` does): the app checks its token at startup without awaiting it, and an answer that
comes back after the test fails the run with "Cannot log after tests are done".

The Seerr flow needs the internet: Seerr looks titles up on TMDB, and the flow says so
when it cannot.

## The native player on a device

`maestro/native-player.yml` signs in on an Android emulator, plays a film on the real
player for twenty seconds, and checks the resume point the server recorded. It needs
Maestro, a release build of the app on the emulator and the server up:

```sh
bun run e2e:flows:player   # e2e/bench/maestro.py --flows, on the one emulator running
```
