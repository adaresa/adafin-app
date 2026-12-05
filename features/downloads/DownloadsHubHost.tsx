import { useDownloadsHubLifecycle } from "./lifecycle";

/** In the root layout: the tabs layout's specs have no native downloader. */
export function DownloadsHubHost() {
  useDownloadsHubLifecycle();
  return null;
}
