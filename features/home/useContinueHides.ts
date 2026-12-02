import { useAtomValue } from "jotai";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { currentCapabilitiesAtom } from "@/adafin/capabilities/atoms";
import { serverKey } from "@/adafin/capabilities/parse";
import { CONTINUE_HIDES_STORAGE_KEY } from "@/adafin/constants";
import { useManhwaContext } from "@/features/manhwa/library/queries";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { writeInfoLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import {
  type ContinueHide,
  ContinueHideStore,
  hideOf,
  hideRequestBody,
} from "./continueHides";
import type { HomeEntry } from "./feed";

export const continueHides = new ContinueHideStore(
  storage,
  CONTINUE_HIDES_STORAGE_KEY,
);

/**
 * Remove from Continue for the signed-in account: the hides to filter rows
 * with, and the action. With the server feed's hide call (S1) the server is
 * told too; the hide shows at once either way.
 */
export const useContinueHides = () => {
  const server = useAtomValue(apiAtom)?.basePath;
  const userId = useAtomValue(userAtom)?.Id ?? "";
  const hideUrl = useAtomValue(currentCapabilitiesAtom)?.home?.hideUrl;
  const { session, ready } = useManhwaContext();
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
      if (hideUrl && ready && session) {
        session
          .request(hideUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(hideRequestBody(record)),
          })
          .catch(() => {
            // The device's hide stands either way; only other devices miss it.
            writeInfoLog("Continue: the server did not take a hide");
          });
      }
    },
    [scope, hideUrl, ready, session],
  );

  const unhide = useCallback(
    (titleKey: string) => continueHides.unhide(scope, titleKey),
    [scope],
  );

  return { hides, hide, unhide };
};
