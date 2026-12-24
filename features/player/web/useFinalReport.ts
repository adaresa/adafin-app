import type { Api } from "@jellyfin/sdk";
import type { PlaybackProgressInfo } from "@jellyfin/sdk/lib/generated-client/models";
import { useEffect, useRef } from "react";

/**
 * Closing the tab ends the page before an ordinary request leaves it: this one
 * outlives the page, and the server keeps the place and stops converting.
 */
export const useFinalReport = (
  api: Api | null,
  read: () => PlaybackProgressInfo | undefined,
) => {
  const latest = useRef({ api, read });
  useEffect(() => {
    latest.current = { api, read };
  });
  useEffect(() => {
    const leave = () => {
      const { api, read } = latest.current;
      const info = read();
      if (!api || !info) return;
      void fetch(`${api.basePath}/Sessions/Playing/Stopped`, {
        method: "POST",
        keepalive: true,
        headers: {
          Authorization: api.authorizationHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ItemId: info.ItemId,
          MediaSourceId: info.MediaSourceId,
          PositionTicks: info.PositionTicks,
          PlaySessionId: info.PlaySessionId || undefined,
        }),
      }).catch(() => {});
    };
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, []);
};
