// The downloaded songs, for the hub: AudioStorage keeps them and has no hook.
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { MUSIC_KEPT_COVER } from "@/constants/Music";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import {
  audioStorageEvents,
  describeKeptSongs,
  keptSongs,
} from "@/providers/AudioStorage";
import {
  keepCover,
  keptCoverUri,
  pruneCovers,
} from "@/providers/AudioStorage/covers";
import type { KeptSong } from "@/providers/AudioStorage/types";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { getJellyfinHeadersForUrl } from "@/utils/customHeaders";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { writeErrorLog } from "@/utils/log";
import { songTitles } from "./model";

/** Item ids in one request, for the length of its URL. */
const DETAILS_PER_REQUEST = 50;

let songs: KeptSong[] | undefined;
const listeners = new Set<() => void>();

let queued = false;
const readAgain = () => {
  if (queued) return;
  queued = true;
  // Told before a finished or failed download is off the list.
  queueMicrotask(() => {
    queued = false;
    songs = undefined;
    for (const listener of listeners) listener();
  });
};
audioStorageEvents.on("change", readAgain);
audioStorageEvents.on("complete", readAgain);
audioStorageEvents.on("error", readAgain);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const snapshot = () => {
  songs ??= keptSongs();
  return songs;
};

export const useKeptSongs = (): readonly KeptSong[] =>
  useSyncExternalStore(subscribe, snapshot);

/**
 * Keeps what the page needs offline: the details of songs downloaded before
 * they were kept with the file, and every album's cover.
 */
export const useSongUpkeep = () => {
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;
  const { serverConnected } = useNetworkStatus();
  const kept = useKeptSongs();
  const titles = useMemo(
    () => songTitles(kept).filter((title) => title.item),
    [kept],
  );
  const online =
    !Platform.isTV && Boolean(api && userId) && serverConnected === true;

  // Text, so that an effect runs again only when there is something new to get.
  const undescribed = kept
    .filter((song) => !song.item && !song.downloading)
    .map((song) => song.itemId)
    .join(",");
  useEffect(() => {
    if (!online || !api || !undescribed) return;
    let on = true;
    void (async () => {
      const ids = undescribed.split(",");
      try {
        for (let at = 0; on && at < ids.length; at += DETAILS_PER_REQUEST) {
          const { data } = await getLibraryApi(api).getItems({
            userId,
            ids: ids.slice(at, at + DETAILS_PER_REQUEST),
          });
          describeKeptSongs(data.Items ?? []);
        }
      } catch (error) {
        writeErrorLog("Reading downloaded songs' details failed", error);
      }
    })();
    return () => {
      on = false;
    };
  }, [online, api, userId, undescribed]);

  const listed = titles.map((title) => title.titleId).join(",");
  useEffect(() => {
    if (!Platform.isTV) pruneCovers(new Set(listed.split(",")));
  }, [listed]);

  const uncovered = titles
    .filter((title) => title.units > 0 && !keptCoverUri(title.titleId))
    .map((title) => title.titleId)
    .join(",");
  useEffect(() => {
    if (!online || !api || !uncovered) return;
    const wanted = new Set(uncovered.split(","));
    let on = true;
    void (async () => {
      for (const { titleId, unitIds, item } of songTitles(keptSongs())) {
        if (!on) return;
        const url = wanted.has(titleId)
          ? getItemImageUrl(api, item, "album", {
              width: MUSIC_KEPT_COVER,
              height: MUSIC_KEPT_COVER,
              pixels: true,
            })
          : null;
        if (!url || keptCoverUri(titleId)) continue;
        await keepCover(
          titleId,
          unitIds[0],
          url,
          getJellyfinHeadersForUrl(url, api.basePath),
        );
      }
    })();
    return () => {
      on = false;
    };
  }, [online, api, uncovered]);
};
