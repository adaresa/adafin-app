import { useDownloadsHubLifecycle } from "./lifecycle";

/**
 * Runs the downloads hub's rules for the life of the app (`lifecycle.ts`),
 * rendered once inside `DownloadProvider` in the root layout. Not in the
 * tabs layout's hooks: that file is rendered by specs that have no native
 * downloader.
 */
export function DownloadsHubHost() {
  useDownloadsHubLifecycle();
  return null;
}
