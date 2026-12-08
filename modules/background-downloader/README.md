# Background Downloader

Native module that downloads large files in the background, used by the video downloads in
`providers/Downloads` and by `providers/AudioStorage`.

- **iOS**: a background `URLSession` with the identifier `<bundleId>.backgrounddownloader`, so a
  transfer continues after the app is suspended or the JS runtime is gone. The task list is
  persisted and restored when the module loads. There is no queue of its own: a task begun while
  the app is in the background is discretionary and rate-limited by iOS, so on cellular the next
  download would wait until the app is opened. Every download becomes a session task when it is
  queued, and one connection per host runs them in turn (HTTP/2 or 3 may run several at once).
  With metadata, a Live Activity shows progress, following the oldest download that is sending.
- **Android**: `OkHttpDownloadManager` runs the transfers inside `DownloadService`, a foreground
  service with a progress notification and a wake lock. Queued downloads wait in a native queue
  and run one at a time; the service keeps the process, and so the queue, running.

`app.json` declares the `audio` background mode; the `withDownloadLiveActivity` config plugin
adds `processing` and the `<bundleId>.downloads` background task.

## API

Import it as `import { BackgroundDownloader } from "@/modules"`. The types are in
[`src/BackgroundDownloader.types.ts`](src/BackgroundDownloader.types.ts).

- `startDownload(url, destinationPath?, metadata?, headers?): Promise<number>` starts a transfer
  now and resolves to its task id.
- `enqueueDownload(url, destinationPath?, metadata?, headers?): Promise<number>` adds it to the
  queue; resolves to the task id if it started at once, `-1` if it is waiting (Android only: on
  iOS it is always a task).
  - `metadata` (`DownloadActivityMetadata`): `itemId` is echoed on every event so JS can match
    them; the rest (title, subtitle, poster, estimated size, translated labels) feeds the iOS
    Live Activity.
  - `headers`: extra request headers, such as a proxy's. They are not persisted natively, so a
    queued download that outlives the process has to be restarted from the app.
- `cancelDownload(taskId)`, `cancelQueuedDownload(url)` (Android; nothing waits natively on iOS),
  `cancelAllDownloads()` (also clears the queue).
- `getActiveDownloads(): Promise<ActiveDownload[]>`: running and queued entries (`taskId` is `-1`
  for a queued one, which only Android has).
- `setAllowsCellularAccess(allowed): boolean` (iOS): applies the "Download on cellular" rule to
  downloads begun from then on. Returns `false` where native cannot hold the rule, and the caller
  enforces it instead.
- `setLiveActivityEnabled(enabled)` and `getLiveActivityDirectory()` (iOS): toggle the Live
  Activity, and the App Group directory its posters go in.
- `addStartedListener`, `addProgressListener`, `addCompleteListener`, `addErrorListener`: each
  returns a subscription to `remove()`.
