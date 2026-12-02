# Download Progress Re-rendered Every `useDownload()` Consumer

**Date**: 2026-12-02
**Category**: state-and-data
**Key files**: `providers/DownloadProvider.tsx`, `providers/DownloadProvider.test.tsx`, `adafin/downloads/whileFocused.ts`

## Detail

The native downloader sends a video's progress every 500 ms, and each event replaces `processesAtom`. The provider
returned a new object literal from every render with `processes` in it, so every component calling `useDownload()`
re-rendered on each event, even one that only wanted a function. Tab screens stay mounted, so Home, Watch, an open
show page and the Downloads hub all re-rendered twice a second while any download ran: in a dev build the JS thread
sat at about 110% of a core and the UI thread at 26%, on every screen. Logcat stays quiet; it only looks like an
idle app that will not idle.

The context value is now memoized, its functions forward to the latest render's, and `useDownload()` exposes
`processes` through a getter that marks the calling component as a reader while it renders; only readers re-render
on an update. Define such a getter with `Object.defineProperty`: in an object literal next to a spread
(`{ ...context, get processes() {} }`) Babel's `_objectSpread` helper reads the getter once and stores the value, so
nothing re-renders and the value goes stale.

To measure: `/proc/<pid>/task/*/stat` thread times over a window (`mqt_v_js` is the JS thread), and a Hermes
sampling profile through Metro's inspector (`/json/list`, a WebSocket with an `Origin` of the Metro host,
`Profiler.start` / `Profiler.stop`). Replacing `processesAtom` with a new empty array every 500 ms through
`Runtime.evaluate` reproduces the load without a download.
