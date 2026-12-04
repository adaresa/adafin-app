import { useDownloadsHubLifecycle } from "./lifecycle";

/** Rendered once in the root layout, not the tabs layout: its specs have no native downloader. */
export function DownloadsHubHost() {
  useDownloadsHubLifecycle();
  return null;
}
