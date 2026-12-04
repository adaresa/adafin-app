import { useAtomValue } from "jotai";
import { selectAtom } from "jotai/utils";
import { useMemo } from "react";
import { apiAtom } from "@/providers/JellyfinProvider";
import { effectiveSettingsAtom } from "@/utils/atoms/settings";
import {
  customHeadersVersionAtom,
  getHeadersForUrl,
} from "@/utils/customHeaders";

// Every image runs this hook: subscribe to the one setting it needs.
const seerrServerUrlAtom = selectAtom(
  effectiveSettingsAtom,
  (settings) => settings.seerrServerUrl,
);

/**
 * Custom proxy auth headers for a URL, by its server (Jellyfin, Seerr), or
 * undefined for a public host such as TMDB.
 */
export function useHeadersForUrl(
  uri?: string | null,
): Record<string, string> | undefined {
  const api = useAtomValue(apiAtom);
  const seerrServerUrl = useAtomValue(seerrServerUrlAtom);
  const customHeadersVersion = useAtomValue(customHeadersVersionAtom);

  return useMemo(
    () =>
      getHeadersForUrl(uri, {
        jellyfinBaseUrl: api?.basePath,
        seerrBaseUrl: seerrServerUrl,
      }),
    // customHeadersVersion: re-resolve after the configuration changes.
    [uri, api?.basePath, seerrServerUrl, customHeadersVersion],
  );
}
