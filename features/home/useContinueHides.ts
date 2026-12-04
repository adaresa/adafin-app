import type { Api } from "@jellyfin/sdk";
import { useAtomValue } from "jotai";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { CONTINUE_HIDES_STORAGE_KEY } from "@/constants/Home";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { currentCapabilitiesAtom } from "@/utils/capabilities/atoms";
import { serverKey } from "@/utils/capabilities/parse";
import { writeInfoLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import {
  type ContinueHide,
  ContinueHideStore,
  hideOf,
  hideRequestBody,
} from "./continueHides";
import type { HomeEntry } from "./feed";
import { pluginPath } from "./serverFeed";

export const continueHides = new ContinueHideStore(
  storage,
  CONTINUE_HIDES_STORAGE_KEY,
);

/**
 * Tells the server about a hide or its undo, so every device shows it. The
 * device's record stands either way: only other devices miss a failed call.
 */
const sendToServer = (
  api: Api | null,
  url: string | undefined,
  body: object,
  what: string,
) => {
  const path = api && url ? pluginPath(api.basePath, url) : undefined;
  if (!api || !path) return;
  api.pluginPost(path, body).catch(() => {
    writeInfoLog(`Continue: the server did not take ${what}`);
  });
};

/**
 * Remove from Continue for the signed-in account: the hides to filter rows
 * with, and the actions. When the server offers its hide calls (the Home
 * feed's `hide` and `unhide`) it is told too, and its feed leaves the title
 * out on every device; the hide shows here at once either way.
 */
export const useContinueHides = () => {
  const api = useAtomValue(apiAtom);
  const server = api?.basePath;
  const userId = useAtomValue(userAtom)?.Id ?? "";
  const home = useAtomValue(currentCapabilitiesAtom)?.home;
  const hideUrl = home?.hideUrl;
  const unhideUrl = home?.unhideUrl;
  const scope = useMemo(
    () => ({ server: server ? serverKey(server) : "", userId }),
    [server, userId],
  );
  useSyncExternalStore(continueHides.subscribe, () => continueHides.version);
  const hides: ContinueHide[] = continueHides.list(scope);

  const hide = useCallback(
    (entry: HomeEntry) => {
      if (!scope.server || !scope.userId) return;
      const record = hideOf(entry, Date.now());
      continueHides.hide(scope, record);
      sendToServer(api, hideUrl, hideRequestBody(record), "a hide");
    },
    [scope, api, hideUrl],
  );

  const unhide = useCallback(
    (titleKey: string) => {
      continueHides.unhide(scope, titleKey);
      sendToServer(api, unhideUrl, { titleKey }, "an undo");
    },
    [scope, api, unhideUrl],
  );

  return { hides, hide, unhide };
};
