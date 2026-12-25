import { useAtomValue } from "jotai";
import { useEffect } from "react";
import { WatchLinkNative } from "@/modules/watch-link";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import {
  customHeadersVersionAtom,
  getJellyfinHeaders,
} from "@/utils/customHeaders";
import { watchAccount } from "./watchAccount";

/**
 * Keeps the watch app signed in as this phone is, with this phone's own token:
 * signing out here ends it there too. `loaded` is false until the stored
 * session was read, when nobody is signed out yet.
 */
export const useShareWithWatch = (loaded: boolean) => {
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;
  // Changed headers are read again.
  useAtomValue(customHeadersVersionAtom);
  const { settings } = useSettings();

  // As text, so that a new object with the same words sends nothing.
  const account =
    WatchLinkNative && api?.accessToken && userId
      ? JSON.stringify(
          watchAccount(
            {
              server: api.basePath,
              token: api.accessToken,
              userId,
              deviceId: api.deviceInfo.id,
              headers: getJellyfinHeaders(api.basePath),
            },
            settings,
          ),
        )
      : null;
  useEffect(() => {
    if (loaded) WatchLinkNative?.share(account);
  }, [account, loaded]);
};
