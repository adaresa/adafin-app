import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking } from "react-native";
import { toast } from "sonner-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { Button } from "@/design/components/Button";
import { CustomHeaderSelector } from "@/features/settings/CustomHeaderSelector";
import { MoreOptions } from "@/features/settings/MoreOptions";
import { ServiceAddress } from "@/features/settings/ServiceAddress";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { useDismissKeyboardOnLeave } from "@/hooks/useDismissKeyboardOnLeave";
import { useIntegrationHeaders } from "@/hooks/useIntegrationHeaders";
import { useNetworkAwareQueryClient } from "@/hooks/useNetworkAwareQueryClient";
import { useServerUrlResolver } from "@/hooks/useServerUrlResolver";
import { useSettings } from "@/utils/atoms/settings";
import { reachabilityProbe } from "@/utils/serverUrl/probes/reachability";

export default function StreamystatsPage() {
  useDismissKeyboardOnLeave();
  const { t } = useTranslation();

  const { settings, updateSettings, pluginSettings } = useSettings();
  const queryClient = useNetworkAwareQueryClient();

  const [url, setUrl] = useState<string>(settings?.streamyStatsServerUrl || "");
  const { headers, resolveOptions } = useIntegrationHeaders("streamystats");
  const hasHeaders = Object.keys(headers ?? {}).length > 0;
  const urlResolver = useServerUrlResolver(reachabilityProbe, resolveOptions);
  const [useForSearch, setUseForSearch] = useState<boolean>(
    settings?.searchEngine === "Streamystats",
  );
  const [movieRecs, setMovieRecs] = useState<boolean>(
    settings?.streamyStatsMovieRecommendations ?? false,
  );
  const [seriesRecs, setSeriesRecs] = useState<boolean>(
    settings?.streamyStatsSeriesRecommendations ?? false,
  );
  const [promotedWatchlists, setPromotedWatchlists] = useState<boolean>(
    settings?.streamyStatsPromotedWatchlists ?? false,
  );
  const [hideWatchlistsTab, setHideWatchlistsTab] = useState<boolean>(
    settings?.hideWatchlistsTab ?? false,
  );

  const isUrlLocked = pluginSettings?.streamyStatsServerUrl?.locked === true;
  const searchLocked = pluginSettings?.searchEngine?.locked === true;
  const hideWatchlistsTabLocked =
    pluginSettings?.hideWatchlistsTab?.locked === true;
  // Enablement follows the locked admin URL the input shows, not local state.
  const effectiveUrl = isUrlLocked
    ? (settings?.streamyStatsServerUrl ?? "")
    : url;
  const isStreamystatsEnabled = !!effectiveUrl;

  const onSave = useCallback(async () => {
    // Keep the raw input as fallback so the URL saves while the host is down.
    const raw = url.trim();
    let cleanUrl = raw.endsWith("/") ? raw.slice(0, -1) : raw;
    if (raw && !isUrlLocked) {
      const result = await urlResolver.resolve(raw);
      if (result.ok) {
        cleanUrl = result.url;
        setUrl(result.url);
      }
    }
    updateSettings({
      streamyStatsServerUrl: cleanUrl,
      searchEngine: useForSearch ? "Streamystats" : "Jellyfin",
      streamyStatsMovieRecommendations: movieRecs,
      streamyStatsSeriesRecommendations: seriesRecs,
      streamyStatsPromotedWatchlists: promotedWatchlists,
      hideWatchlistsTab: hideWatchlistsTab,
    });
    queryClient.invalidateQueries({ queryKey: ["search"] });
    queryClient.invalidateQueries({ queryKey: ["streamystats"] });
    toast.success(t("home.settings.plugins.streamystats.toasts.saved"));
  }, [
    url,
    isUrlLocked,
    urlResolver.resolve,
    useForSearch,
    movieRecs,
    seriesRecs,
    promotedWatchlists,
    hideWatchlistsTab,
    updateSettings,
    queryClient,
    t,
  ]);

  const handleClearStreamystats = useCallback(() => {
    setUrl("");
    setUseForSearch(false);
    setMovieRecs(false);
    setSeriesRecs(false);
    setPromotedWatchlists(false);
    setHideWatchlistsTab(false);
    updateSettings({
      streamyStatsServerUrl: "",
      searchEngine: "Jellyfin",
      streamyStatsMovieRecommendations: false,
      streamyStatsSeriesRecommendations: false,
      streamyStatsPromotedWatchlists: false,
      hideWatchlistsTab: false,
    });
    queryClient.invalidateQueries({ queryKey: ["streamystats"] });
    queryClient.invalidateQueries({ queryKey: ["search"] });
    toast.success(t("home.settings.plugins.streamystats.toasts.disabled"));
  }, [updateSettings, queryClient, t]);

  const handleOpenLink = () => {
    Linking.openURL("https://github.com/fredrikburmester/streamystats");
  };

  if (!settings) return null;

  return (
    <SettingsPage title='Streamystats'>
      <ServiceAddress
        label={t("home.settings.plugins.streamystats.url")}
        example={t("home.settings.plugins.streamystats.server_url_placeholder")}
        hint={t("home.settings.plugins.streamystats.streamystats_search_hint")}
        link={t(
          "home.settings.plugins.streamystats.read_more_about_streamystats",
        )}
        onLink={handleOpenLink}
        lockedByAdmin={isUrlLocked}
        editable={!isUrlLocked}
        value={effectiveUrl}
        resolver={urlResolver}
        onChangeText={(text) => {
          setUrl(text);
          urlResolver.reset();
        }}
        onBlur={() => {
          const candidate = url.trim();
          if (candidate) {
            urlResolver.resolve(candidate).then((r) => {
              if (r.ok) setUrl(r.url);
            });
          }
        }}
      />

      <ListGroup>
        <ListItem
          title={t("home.settings.plugins.streamystats.enable_search")}
          disabledByAdmin={searchLocked}
        >
          {/* Locked: shows the admin value; local state would let it flip while the write is dropped. */}
          <SettingSwitch
            value={
              searchLocked
                ? settings?.searchEngine === "Streamystats"
                : useForSearch
            }
            disabled={!isStreamystatsEnabled || searchLocked}
            onValueChange={setUseForSearch}
          />
        </ListItem>
        {/* No movie, series or promoted watchlist rows on the phone's Home; TV's Home reads them. */}
        <ListItem
          title={t("home.settings.plugins.streamystats.hide_watchlists_tab")}
          disabledByAdmin={hideWatchlistsTabLocked}
        >
          <SettingSwitch
            value={
              hideWatchlistsTabLocked
                ? (settings?.hideWatchlistsTab ?? false)
                : hideWatchlistsTab
            }
            onValueChange={setHideWatchlistsTab}
            disabled={!isStreamystatsEnabled || hideWatchlistsTabLocked}
          />
        </ListItem>
      </ListGroup>

      <Button
        label={t("home.settings.plugins.streamystats.save")}
        onPress={onSave}
      />

      <MoreOptions label={t("custom_headers.title")} startsOpen={hasHeaders}>
        <CustomHeaderSelector integrationKey='streamystats' />
      </MoreOptions>

      {!isUrlLocked && isStreamystatsEnabled ? (
        <ListGroup>
          <ListItem
            title={t("home.settings.plugins.streamystats.disable_streamystats")}
            textColor='red'
            onPress={handleClearStreamystats}
          />
        </ListGroup>
      ) : null}
    </SettingsPage>
  );
}
