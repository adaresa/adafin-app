import { atom } from "jotai";
import { DOWNLOAD_QUALITY_STORAGE_KEY } from "@/constants/DownloadsHub";
import { BITRATES, type Bitrate } from "@/constants/Playback";
import { toDownloadBitrate } from "@/utils/bitrate";
import { storage } from "@/utils/mmkv";
import { store } from "@/utils/store";

const byKey = (key?: string): Bitrate | undefined =>
  BITRATES.find((bitrate) => bitrate.key === key);

/** The quality picked for downloads; none follows the playback quality. */
export const downloadQualityAtom = atom<Bitrate | undefined>(
  byKey(storage.getString(DOWNLOAD_QUALITY_STORAGE_KEY)),
);

export const setDownloadQuality = (bitrate: Bitrate) => {
  store.set(downloadQualityAtom, bitrate);
  storage.set(DOWNLOAD_QUALITY_STORAGE_KEY, bitrate.key);
};

/** What a download is made at when nothing else is asked for. */
export const defaultDownloadBitrate = (
  playback: Bitrate,
  picked: Bitrate | undefined = store.get(downloadQualityAtom),
): Bitrate => picked ?? toDownloadBitrate(playback);
