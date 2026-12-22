import { useDownloadsHubLifecycle } from "./lifecycle";
import { useSongUpkeep } from "./songs";

/** In the root layout: the tabs layout's specs have no native downloader. */
export function DownloadsHubHost() {
  useDownloadsHubLifecycle();
  useSongUpkeep();
  return null;
}
