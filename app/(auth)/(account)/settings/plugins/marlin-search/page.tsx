import { useState } from "react";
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
import { streamystatsAnswersSearch } from "@/utils/searchEngine";
import { reachabilityProbe } from "@/utils/serverUrl/probes/reachability";

export default function MarlinSearchPage() {
  useDismissKeyboardOnLeave();
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const queryClient = useNetworkAwareQueryClient();

  const [value, setValue] = useState<string>(settings?.marlinServerUrl || "");
  const { headers, resolveOptions } = useIntegrationHeaders("marlin");
  const hasHeaders = Object.keys(headers ?? {}).length > 0;
  const urlResolver = useServerUrlResolver(reachabilityProbe, resolveOptions);

  const searchEngineLocked = pluginSettings?.searchEngine?.locked === true;
  const marlinUrlLocked = pluginSettings?.marlinServerUrl?.locked === true;
  // The merged URL, as the search screen uses; the raw plugin value misses a user-set one.
  const streamystatsSearch = streamystatsAnswersSearch(settings);

  const onSave = async (val: string) => {
    // Keep the raw input as fallback so the URL saves while the host is down.
    const raw = val.trim();
    let toPersist = !raw.endsWith("/") ? raw : raw.slice(0, -1);
    if (raw) {
      const result = await urlResolver.resolve(raw);
      if (result.ok) {
        toPersist = result.url;
        setValue(result.url);
      }
    }
    updateSettings({ marlinServerUrl: toPersist });
    toast.success(t("home.settings.plugins.marlin_search.toasts.saved"));
  };

  const handleOpenLink = () => {
    Linking.openURL("https://github.com/fredrikburmester/marlin-search");
  };

  if (!settings) return null;

  return (
    <SettingsPage title='Marlin Search'>
      <ListGroup>
        <ListItem
          title={t("home.settings.plugins.marlin_search.enable_marlin_search")}
          disabledByAdmin={searchEngineLocked}
          // While Streamystats answers searches the whole row is blocked, not just the Switch.
          disabled={streamystatsSearch}
          onPress={() => {
            updateSettings({ searchEngine: "Jellyfin" });
            queryClient.invalidateQueries({ queryKey: ["search"] });
          }}
        >
          <SettingSwitch
            value={settings.searchEngine === "Marlin"}
            disabled={searchEngineLocked || streamystatsSearch}
            onValueChange={(val) => {
              updateSettings({ searchEngine: val ? "Marlin" : "Jellyfin" });
              queryClient.invalidateQueries({ queryKey: ["search"] });
            }}
          />
        </ListItem>
      </ListGroup>

      <ServiceAddress
        label={t("home.settings.plugins.marlin_search.url")}
        example={t(
          "home.settings.plugins.marlin_search.server_url_placeholder",
        )}
        hint={t("home.settings.plugins.marlin_search.marlin_search_hint")}
        link={t("home.settings.plugins.marlin_search.read_more_about_marlin")}
        onLink={handleOpenLink}
        lockedByAdmin={marlinUrlLocked}
        editable={!marlinUrlLocked && settings.searchEngine === "Marlin"}
        value={value}
        resolver={urlResolver}
        onChangeText={(text) => {
          setValue(text);
          urlResolver.reset();
        }}
        onBlur={() => {
          const candidate = value.trim();
          if (candidate) {
            urlResolver.resolve(candidate).then((r) => {
              if (r.ok) setValue(r.url);
            });
          }
        }}
      />

      {marlinUrlLocked ? null : (
        <Button
          label={t("home.settings.plugins.marlin_search.save_button")}
          disabled={value.trim() === (settings.marlinServerUrl ?? "")}
          onPress={() => onSave(value)}
        />
      )}

      <MoreOptions label={t("custom_headers.title")} startsOpen={hasHeaders}>
        <CustomHeaderSelector integrationKey='marlin' />
      </MoreOptions>
    </SettingsPage>
  );
}
