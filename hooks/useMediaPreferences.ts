import type {
  CultureDto,
  PublicSystemInfo,
  UserConfiguration,
  UserDto,
} from "@jellyfin/sdk/lib/generated-client/models";
import {
  getLocalizationApi,
  getSystemApi,
  getUserApi,
} from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import { SERVER_INFO_STALE_TIME_MS } from "@/constants/Jellyfin";
import { useNetworkAwareQueryClient } from "@/hooks/useNetworkAwareQueryClient";
import { apiAtom } from "@/providers/JellyfinProvider";
import { type Settings, useSettings } from "@/utils/atoms/settings";
import {
  ORIGINAL_LANGUAGE,
  supportsOriginalAudioLanguage,
} from "@/utils/jellyfin/serverVersion";
import { buildUserConfigurationPayload } from "@/utils/jellyfin/userConfiguration";

// Stable reference so a pending cultures query does not churn effect deps.
const EMPTY_CULTURES: CultureDto[] = [];

export interface MediaPreferences {
  settings: Settings | null;
  /** Writes locally and mirrors the change to the Jellyfin user profile. */
  updateMediaSettings: (update: Partial<Settings>) => void;
  user: UserDto | undefined;
  cultures: CultureDto[];
  /** The server is new enough to resolve the original-language audio track. */
  supportsOriginalAudioLanguage: boolean;
  /** Every query the audio-language controls depend on has answered. */
  isReady: boolean;
}

/**
 * Two-way binding between the local settings and the Jellyfin user profile:
 * seeds the local copy from the server, mirrors local edits back. The local
 * copy (subtitle mode, default audio and subtitle languages and the related
 * toggles) is a cache, as tracks are resolved client-side, offline too, so
 * every write to them goes through here. Shared by phone and TV settings.
 */
export function useMediaPreferences(): MediaPreferences {
  const { settings, updateSettings, pluginSettings } = useSettings();
  const api = useAtomValue(apiAtom);
  const queryClient = useNetworkAwareQueryClient();

  const { data: user } = useQuery({
    queryKey: ["authUser"],
    queryFn: async () => {
      if (!api) return;
      const res = await getUserApi(api).getCurrentUser();
      return res.data;
    },
    enabled: !!api,
    staleTime: 0,
  });

  const { data: serverInfo, isSuccess: isServerInfoAvailable } = useQuery({
    queryKey: ["jellyfin", "serverInfo"],
    queryFn: async (): Promise<PublicSystemInfo | null> => {
      if (!api) return null;
      return (await getSystemApi(api).getPublicSystemInfo()).data;
    },
    enabled: !!api,
    staleTime: SERVER_INFO_STALE_TIME_MS,
  });
  const supportsOriginalLanguage =
    isServerInfoAvailable && supportsOriginalAudioLanguage(serverInfo?.Version);

  const { data: cultures = EMPTY_CULTURES, isSuccess: areCulturesAvailable } =
    useQuery({
      queryKey: ["cultures"],
      queryFn: async () => {
        if (!api) return EMPTY_CULTURES;
        const res = await getLocalizationApi(api).getCultures();
        return res.data;
      },
      enabled: !!api,
      staleTime: 43200000, // 12 hours
    });

  // On the queries having answered, not on a non-empty payload: a server with
  // no cultures would leave the audio settings loading forever.
  const isReady = !!user && isServerInfoAvailable && areCulturesAvailable;

  /**
   * What the server's configuration holds, by our writes. Jellyfin replaces the
   * whole configuration on write, and `user` refreshes only after the round
   * trip, so two quick edits merged onto `user` would revert the first.
   */
  const serverConfigRef = useRef<UserConfiguration | undefined>(undefined);
  useEffect(() => {
    if (user?.Configuration) serverConfigRef.current = user.Configuration;
  }, [user]);

  /** Merges onto the server's copy; resolves true when the server accepted it. */
  const updateUserConfiguration = useCallback(
    async (
      configuration: Partial<UserConfiguration>,
      { invalidateItems = false }: { invalidateItems?: boolean } = {},
    ): Promise<boolean> => {
      if (!api) return false;
      const merged = { ...serverConfigRef.current, ...configuration };
      try {
        await getUserApi(api).updateUserConfiguration({
          userConfiguration: merged,
        });
        serverConfigRef.current = merged;
        queryClient.invalidateQueries({ queryKey: ["authUser"] });
        if (invalidateItems) {
          // Feeds the server-computed Default*StreamIndex of every item.
          queryClient.invalidateQueries({ queryKey: ["item"] });
        }
        return true;
      } catch {
        // The local copy still applies; the next mount re-seeds from the server.
        return false;
      }
    },
    [api, queryClient],
  );

  const updateMediaSettings = useCallback(
    (update: Partial<Settings>) => {
      // Admin-locked audio keys must reach neither local storage nor the server.
      if (
        ("defaultAudioLanguage" in update &&
          (pluginSettings?.defaultAudioLanguage?.locked ||
            pluginSettings?.playDefaultAudioTrack?.locked)) ||
        ("playDefaultAudioTrack" in update &&
          pluginSettings?.playDefaultAudioTrack?.locked)
      ) {
        return;
      }

      // Waits for the cultures and the version gate; other settings stay writable.
      if ("defaultAudioLanguage" in update && !isReady) return;

      let nextUpdate = update;
      if ("defaultAudioLanguage" in update) {
        const picksOriginal =
          update.defaultAudioLanguage?.ThreeLetterISOLanguageName ===
          ORIGINAL_LANGUAGE;
        const clearsPreference = update.defaultAudioLanguage === null;
        const leavesOriginal =
          !picksOriginal &&
          supportsOriginalLanguage &&
          settings?.defaultAudioLanguage?.ThreeLetterISOLanguageName ===
            ORIGINAL_LANGUAGE;

        // Jellyfin short-circuits to the default-flagged stream when
        // PlayDefaultAudioTrack is set, defeating the original-language pick.
        if (picksOriginal) {
          nextUpdate = { ...update, playDefaultAudioTrack: false };
        } else if (leavesOriginal && clearsPreference) {
          // Restored only when the preference is cleared: with a real language
          // picked it would send the server back to the default-flagged stream.
          nextUpdate = { ...update, playDefaultAudioTrack: true };
        }
      }

      updateSettings(nextUpdate);

      const configuration = buildUserConfigurationPayload(nextUpdate);
      if (Object.keys(configuration).length === 0) return;
      void updateUserConfiguration(configuration, { invalidateItems: true });
    },
    [
      isReady,
      pluginSettings?.defaultAudioLanguage?.locked,
      pluginSettings?.playDefaultAudioTrack?.locked,
      settings,
      supportsOriginalLanguage,
      updateSettings,
      updateUserConfiguration,
    ],
  );

  // Seeds once per user, not per refetch: every edit invalidates ["authUser"],
  // and re-seeding would snap the control back to the server's old value.
  // The correction below is not under that guard: it stops matching by itself
  // once the server is fixed, and must re-run when serverInfo changes.
  const playDefaultAudioTrackLocked =
    pluginSettings?.playDefaultAudioTrack?.locked;
  const seededForUserId = useRef<string | null>(null);
  const correctedForUserId = useRef<string | null>(null);
  useEffect(() => {
    if (!isReady || !user?.Id) return;

    const config = user.Configuration;
    const userAudioPreference = config?.AudioLanguagePreference;
    const findCulture = (code: string | null | undefined) =>
      code
        ? cultures.find((c) => c.ThreeLetterISOLanguageName === code)
        : undefined;

    // Original language plus PlayDefaultAudioTrack keeps falling back to the
    // default-flagged stream: correct that one field server-side.
    const correctsPlayDefaultAudioTrack =
      supportsOriginalLanguage &&
      userAudioPreference === ORIGINAL_LANGUAGE &&
      config?.PlayDefaultAudioTrack === true &&
      !playDefaultAudioTrackLocked;

    if (seededForUserId.current !== user.Id) {
      seededForUserId.current = user.Id;

      // Only keys the server sent: an `undefined` toggle renders off and
      // refuses to stay on.
      const seed: Partial<Settings> = {};
      if (config?.SubtitleLanguagePreference !== undefined) {
        seed.defaultSubtitleLanguage = findCulture(
          config.SubtitleLanguagePreference,
        );
      }
      if (userAudioPreference !== undefined) {
        // The original-language sentinel is not in the cultures list.
        seed.defaultAudioLanguage =
          userAudioPreference === ORIGINAL_LANGUAGE && supportsOriginalLanguage
            ? ({ ThreeLetterISOLanguageName: ORIGINAL_LANGUAGE } as CultureDto)
            : findCulture(userAudioPreference);
      }
      if (config?.SubtitleMode !== undefined) {
        seed.subtitleMode = config.SubtitleMode;
      }
      if (config?.PlayDefaultAudioTrack !== undefined) {
        // From the correction, not the raw field: track resolution cannot wait
        // for the PATCH.
        seed.playDefaultAudioTrack = correctsPlayDefaultAudioTrack
          ? false
          : config.PlayDefaultAudioTrack;
      }
      if (config?.RememberAudioSelections !== undefined) {
        seed.rememberAudioSelections = config.RememberAudioSelections;
      }
      if (config?.RememberSubtitleSelections !== undefined) {
        seed.rememberSubtitleSelections = config.RememberSubtitleSelections;
      }

      if (Object.keys(seed).length > 0) updateSettings(seed);
    }

    // The ref only de-duplicates the fire-and-forget write; cleared on failure
    // so a rejected write is retried.
    if (
      correctsPlayDefaultAudioTrack &&
      correctedForUserId.current !== user.Id
    ) {
      correctedForUserId.current = user.Id;
      updateSettings({ playDefaultAudioTrack: false });
      void updateUserConfiguration(
        { PlayDefaultAudioTrack: false },
        { invalidateItems: true },
      ).then((ok) => {
        if (!ok) correctedForUserId.current = null;
      });
    }
    // Not updateSettings: it changes on every settings write, ours included.
  }, [
    user,
    isReady,
    cultures,
    supportsOriginalLanguage,
    playDefaultAudioTrackLocked,
    updateUserConfiguration,
  ]);

  return {
    settings,
    updateMediaSettings,
    user,
    cultures,
    supportsOriginalAudioLanguage: supportsOriginalLanguage,
    isReady,
  };
}
