import { useQuery } from "@tanstack/react-query";
import { atom, useAtom, useAtomValue } from "jotai";
import {
  SEERR_COOKIES_STORAGE_KEY,
  SEERR_PUBLIC_SETTINGS_STALE_MS,
  SEERR_USER_STORAGE_KEY,
} from "@/constants/Seerr";
import type { User as SeerrUser } from "@/features/seerr/types";
import { storage } from "@/utils/mmkv";
import "@/augmentations";
import { t } from "i18next";
import { useCallback, useMemo } from "react";
import { toast } from "sonner-native";
import {
  isMovieOrTvResult,
  mediaTypeOf,
  titleOf,
  yearOf,
} from "@/features/seerr/media";
import { isSeerrQuery, touchedByRequest } from "@/features/seerr/queries";
import { sendSeerrRequest } from "@/features/seerr/requestFlow";
import { clearSeerrStorageData, SeerrApi } from "@/features/seerr/SeerrApi";
import type { MediaRequestBody } from "@/features/seerr/types";
import { useNetworkAwareQueryClient } from "@/hooks/useNetworkAwareQueryClient";
import { useSettings } from "@/utils/atoms/settings";
import {
  customHeadersVersionAtom,
  getIntegrationHeaders,
} from "@/utils/customHeaders";

const seerrUserAtom = atom(storage.get<SeerrUser>(SEERR_USER_STORAGE_KEY));

export const seerrPublicSettingsQuery = (seerrApi: SeerrApi | undefined) => ({
  // Per server: after signing in to another one, its own settings apply.
  queryKey: ["seerr", "settings", "public", seerrApi?.axios.defaults.baseURL],
  queryFn: async () => (await seerrApi?.publicSettings()) ?? null,
  enabled: !!seerrApi,
  staleTime: SEERR_PUBLIC_SETTINGS_STALE_MS,
});

// A new client once the image cache applies, so readers that keep an image
// URL until the client changes build it again.
export const useSeerrImageCache = (client: SeerrApi | undefined) => {
  const { data } = useQuery(seerrPublicSettingsQuery(client));
  const cacheImages = data?.cacheImages ?? false;
  return useMemo(
    () => (client && cacheImages ? client.withImageCache() : client),
    [client, cacheImages],
  );
};

export const useSeerr = () => {
  const { settings, updateSettings } = useSettings();
  const [seerrUser, setSeerrUser] = useAtom(seerrUserAtom);
  const customHeadersVersion = useAtomValue(customHeadersVersionAtom);
  const queryClient = useNetworkAwareQueryClient();

  const client = useMemo(() => {
    const cookies = storage.get<string[]>(SEERR_COOKIES_STORAGE_KEY);
    const apiKey = settings?.seerrApiKey;
    if (settings?.seerrServerUrl && seerrUser && (cookies || apiKey)) {
      const api = new SeerrApi(
        settings.seerrServerUrl,
        getIntegrationHeaders("seerr"),
        apiKey,
      );
      api.actAsUserId = seerrUser.id;
      return api;
    }
    return undefined;
    // customHeadersVersion: rebuild the client when the headers change.
  }, [
    settings?.seerrServerUrl,
    settings?.seerrApiKey,
    seerrUser,
    customHeadersVersion,
  ]);
  const seerrApi = useSeerrImageCache(client);

  const clearAllSeerrData = useCallback(async () => {
    clearSeerrStorageData();
    // The persisted cache outlives the session; the next Seerr would show it.
    queryClient.removeQueries({
      predicate: (query) => isSeerrQuery(query.queryKey),
    });
    setSeerrUser(undefined);
    updateSettings({
      seerrServerUrl: undefined,
      seerrApiKey: undefined,
    });
  }, [queryClient]);

  const refreshAfterRequest = useCallback(
    (title?: { mediaType: string; mediaId: number }) =>
      queryClient.invalidateQueries({
        predicate: (query) => touchedByRequest(title)(query.queryKey),
      }),
    [queryClient],
  );

  // Resolves on Seerr's answer, or at once when the same request is on its way.
  const requestMedia = useCallback(
    (
      title: string,
      request: MediaRequestBody,
      onSuccess?: () => void,
    ): Promise<void> => {
      if (!seerrApi) return Promise.resolve();
      return sendSeerrRequest({
        key: JSON.stringify(request),
        send: () => seerrApi.request(request),
        refresh: () =>
          refreshAfterRequest({
            mediaType: request.mediaType,
            mediaId: request.mediaId,
          }),
        onOutcome: (outcome) => {
          switch (outcome.kind) {
            case "requested":
              toast.success(t("seerr.toasts.requested_item", { item: title }));
              onSuccess?.();
              break;
            case "declined":
              toast.error(
                t("seerr.toasts.you_dont_have_permission_to_request"),
              );
              break;
            case "failed":
              toast.error(
                t("seerr.toasts.something_went_wrong_requesting_media"),
              );
              break;
            case "refused":
              toast.error(
                t("seerr.toasts.something_went_wrong_requesting_media"),
                { description: outcome.message },
              );
              break;
          }
        },
      });
    },
    [seerrApi, refreshAfterRequest],
  );

  const seerrRegion = useMemo(
    // Seerr has streamingRegion and discoverRegion, no region.
    () => seerrUser?.settings?.discoverRegion || "US",
    [seerrUser],
  );

  const seerrLocale = useMemo(() => {
    return seerrUser?.settings?.locale || "en";
  }, [seerrUser]);

  return {
    seerrApi,
    seerrUser,
    setSeerrUser,
    clearAllSeerrData,
    isSeerrMovieOrTvResult: isMovieOrTvResult,
    getTitle: titleOf,
    getYear: yearOf,
    getMediaType: mediaTypeOf,
    seerrRegion,
    seerrLocale,
    requestMedia,
    refreshAfterRequest,
  };
};

export * from "@/features/seerr/SeerrApi";
