# Flow tests

The app's main flows (sign-in, Home, the libraries, and next playback, downloads,
the manhwa reader and Seerr) run against a local copy of the server stack: the
production images of Jellyfin, Komga, Seerr and Caddy, and the manhwa bridge copied from
the server repository.

```sh
bun run e2e:flows:up     # reset and seed the server, about 30 s
bun run test:flows       # the flow tests, *.flow-test.ts(x), about 15 s
bun run e2e:flows:down   # stop it and remove its volumes
```

`e2e:flows:up` always starts from nothing, so it is also the reset. It needs Docker
Desktop, FFmpeg and Python 3.11+, and finds the bridge in a checkout of the server
repository named `adafin` beside this one or one of its parents; set
`ADAFIN_SERVER_REPO` to point elsewhere. The tests read `.state/server.json`, which the
seed writes: addresses, the test accounts and the ids of what it holds.

## The server

| Address | What |
| --- | --- |
| `http://127.0.0.1:18400` | The app's server: Jellyfin behind Caddy, with the capability document, the bridge and Komga's gate, routed as in production (`Caddyfile`) |
| `http://127.0.0.1:18401` | The same Jellyfin on its own: a stock server, video only |
| `http://127.0.0.1:18455` | Seerr, onboarded against that Jellyfin |
| `http://127.0.0.1:18425` | Komga directly, for the seed only |

The Android emulator reaches them at `10.0.2.2`; the front rewrites that origin for the
bridge. Ports move with `FLOWS_PORT`, `FLOWS_JELLYFIN_PORT`, `FLOWS_SEERR_PORT` and
`FLOWS_KOMGA_PORT`.

It holds two films, a show with three episodes and a manhwa series with three chapters,
all generated test patterns. The bridge lets in the Jellyfin profile `root` only, so
`root` is the reader; `viewer` is a profile the bridge refuses. Passwords are in
`server.py`: throwaway values of this stack.

## Writing a flow test

Name it `*.flow-test.tsx` next to the code it covers. The app's code runs whole: only
native code, storage and the keychain are doubles (`test-utils/flows/setup.ts`). Start
signed in with `renderSignedIn` (`test-utils/flows/app.tsx`), set what another device
would have left with `test-utils/flows/session.ts` and `manhwa.ts`, and leave the server
as you found it: the files share one server and run one at a time.
