# Background Downloader

Native module that downloads large files in the background, used by the video downloads in
`providers/Downloads` and by `providers/AudioStorage`.

- **iOS**: a background `URLSession` with the identifier `<bundleId>.backgrounddownloader`, so a
  transfer continues after the app is suspended or the JS runtime is gone. The task list is
  persisted and restored when the module loads. A task begun while the app is in the background is
  discretionary and rate-limited by iOS (on cellular it can wait until the app is opened), so an
  original-file download becomes a session task the moment it is queued, from the foreground, and
  the session runs them side by side. Server transcodes (`metadata.transcoded`) each cost the
  server an ffmpeg process: two run at once, the rest wait in a small persisted native queue and
  begin as slots free up. A task begun while the app was in the background that has received
  nothing is created again when the app comes to the foreground, so a deferred one can't hold a
  slot for hours. A cancellation by the system (a force quit, Background App Refresh off, low
  resources) reaches JS as an `onDownloadError` with `interrupted`, and JS queues it again. With
  metadata, one Live Activity sums every download ("3 downloading · 1.2 of 4.8 GB"); music
  downloads have none and stay out of it.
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
  queue; resolves to the task id if it started at once, `-1` if it is waiting (Android's queue,
  or an iOS transcode waiting for a slot); `onDownloadStarted` follows when it begins.
  - `metadata` (`DownloadActivityMetadata`): `itemId` is echoed on every event so JS can match
    them; the rest (title, subtitle, poster, estimated size, translated labels) feeds the iOS
    Live Activity.
  - `headers`: extra request headers, such as a proxy's. They are not persisted natively, so a
    queued download that outlives the process has to be restarted from the app.
- `cancelDownload(taskId)`; `cancelQueuedDownload(url)`, which on iOS also cancels a running task
  of that URL (JS may cancel before it knows the task id); `cancelAllDownloads()` (also clears
  the queue).
- `getActiveDownloads(): Promise<ActiveDownload[]>`: running and queued entries (`taskId` is `-1`
  for a queued one). On iOS a running one carries the cellular rule it was created with
  (`allowsCellular`), and an entry whose completion or cancellation is still to be delivered
  (after a relaunch) is `settling`: JS waits a little for it before queueing it again.
- `setAllowsCellularAccess(allowed): boolean` (iOS): applies the "Download on cellular" rule to
  downloads begun from then on; a task keeps its rule, so JS restarts the ones that no longer
  match. Returns `false` where native cannot hold the rule, and the caller enforces it instead.
- `setLiveActivityEnabled(enabled)` and `getLiveActivityDirectory()` (iOS): toggle the Live
  Activity, and the App Group directory its posters go in.
- `addStartedListener`, `addProgressListener`, `addCompleteListener`, `addErrorListener`: each
  returns a subscription to `remove()`.
