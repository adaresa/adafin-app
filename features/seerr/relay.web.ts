import { OWN_SERVER } from "@/utils/jellyfin/ownServer";
import { storage } from "@/utils/mmkv";
import type { SeerrRelay } from "./relay";

/**
 * Seerr answers no page from another address, so the plugin passes the calls
 * on. It keeps Seerr's session in a cookie no script can read, so a reloaded
 * page is still signed in and no password has to be stored.
 */
export const relayAt = (server: string): SeerrRelay => {
  const baseUrl = `${server}/adafin/v1/seerr`;
  return {
    baseUrl,
    headers: () => ({
      Authorization: `MediaBrowser Token="${storage.getString("token") ?? ""}"`,
    }),
    forget: () => {
      // Kept alive: the page may be on its way out.
      fetch(`${baseUrl}/session`, { method: "DELETE", keepalive: true }).catch(
        () => {},
      );
    },
  };
};

export const seerrRelay = OWN_SERVER === null ? undefined : relayAt(OWN_SERVER);
