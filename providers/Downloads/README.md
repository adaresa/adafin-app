# Downloads

The video download engine behind `DownloadProvider` (`useDownload()` in
`providers/DownloadProvider.tsx`). Transfers go through the native
[background downloader](../../modules/background-downloader/README.md); the Downloads screen,
pausing and the "Download on cellular" rule live in `features/downloads`.

## Flow

1. **Start** (`useDownloadOperations`): trickplay images, external subtitles, segments and cover
   images are fetched first, a pending record is saved, and the video is enqueued natively with
   the item id (and, on iOS, the Live Activity metadata).
2. **Events** (`useDownloadEventHandlers`): native events are matched by item id and update the
   in-memory processes. On completion the pending record is finalized into the downloads database
   and a notification is sent; a failure is classified for the log and the user.
3. **Reconciliation** (`useDownloadReconciliation`): on launch, pending records left by an earlier
   run are reattached to their native task, re-enqueued, finalized from the finished file, or
   dropped.
4. **Delete**: the database entry and every associated file (video, subtitles, trickplay) go.

Pausing is built on top of this engine: `features/downloads/parked.ts` moves the pending record
aside and cancels the transfer, and resuming enqueues it again. The cellular rule is held natively
on iOS and by parking elsewhere (`features/downloads/cellular.ts`).

## Files

```
providers/Downloads/
├── additionalDownloads.ts   # trickplay, subtitles, segments, cover images
├── database.ts              # downloaded items in MMKV
├── downloadErrors.ts        # sorts native error strings: user environment or reportable
├── downloadRequest.ts       # whether a single-item download has no media source
├── cancelledTransfers.ts    # native transfers cancelled in this run, whose events can still come
├── fileOperations.ts        # deleting files and measuring sizes
├── finishDownload.ts        # records a finished download, removes the files of one it replaces
├── liveActivity.ts          # iOS Live Activity metadata and poster
├── notifications.ts         # completion notification
├── pendingDownloads.ts      # persisted in-flight records, finalized into the database
├── types.ts
├── utils.ts                 # file names and URI/path conversion
└── hooks/
    ├── useDownloadEventHandlers.ts
    ├── useDownloadOperations.ts      # start, cancel, delete
    ├── useDownloadReconciliation.ts
    ├── useDownloadSpeedCalculator.ts # speed and ETA
    ├── useDownloadStalled.ts         # a running download that has gone quiet
    └── useDownloadedItems.ts         # the downloaded items, reread on refresh
```
