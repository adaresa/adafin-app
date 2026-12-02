/**
 * The downloads settings, one set for both engines.
 *
 * "Download on cellular" and "Pause all" are stored with the chapter engine's
 * settings, and the video downloads read the same two values. Smart
 * downloads has its own key.
 */
import { atom } from "jotai";
import { SMART_DOWNLOADS_STORAGE_KEY } from "@/constants/DownloadsHub";
import {
  downloadSettingsAtom,
  setDownloadSettings,
} from "@/features/manhwa/downloads/downloads";
import { storage } from "@/utils/mmkv";
import { store } from "@/utils/store";

export interface HubSettings {
  /** Download on cellular and metered networks; off waits for Wi-Fi. */
  allowCellular: boolean;
  /** Pause all, both engines. */
  paused: boolean;
  /** Smart downloads: finished units go, the next ones come. Off by default. */
  smart: boolean;
}

const loadSmart = (): boolean => {
  try {
    const raw = storage.getString(SMART_DOWNLOADS_STORAGE_KEY);
    return raw ? JSON.parse(raw) === true : false;
  } catch {
    return false;
  }
};

export const smartDownloadsAtom = atom<boolean>(loadSmart());

export const hubSettingsAtom = atom<HubSettings>((get) => {
  const shared = get(downloadSettingsAtom);
  return {
    allowCellular: shared.allowCellular,
    paused: shared.paused,
    smart: get(smartDownloadsAtom),
  };
});

export const setHubSettings = (change: Partial<HubSettings>) => {
  const { smart, ...shared } = change;
  if (smart !== undefined) {
    store.set(smartDownloadsAtom, smart);
    storage.set(SMART_DOWNLOADS_STORAGE_KEY, JSON.stringify(smart));
  }
  if (Object.keys(shared).length > 0) setDownloadSettings(shared);
};

export const hubSettings = () => store.get(hubSettingsAtom);
