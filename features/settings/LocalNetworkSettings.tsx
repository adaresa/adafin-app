import { Ionicons } from "@expo/vector-icons";
import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { TouchableOpacity, View } from "react-native";
import { toast } from "sonner-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { useWifiSSID } from "@/hooks/useWifiSSID";
import { openLocationSettings } from "@/modules/wifi-ssid";
import { useServerUrl } from "@/providers/ServerUrlProvider";
import { storage } from "@/utils/mmkv";
import {
  getServerLocalConfig,
  type LocalNetworkConfig,
  updateServerLocalConfig,
} from "@/utils/secureCredentials";
import { getExplicitServerUrl, isHttpUrl } from "@/utils/serverUrl/candidates";
import { jellyfinProbe } from "@/utils/serverUrl/probes/jellyfin";
import { Button } from "../../components/Button";
import { ServerUrlField } from "../../components/common/ServerUrlField";
import { Text } from "../../components/common/Text";
import { ListGroup } from "../../components/list/ListGroup";
import { ListItem } from "../../components/list/ListItem";

const DEFAULT_CONFIG: LocalNetworkConfig = {
  localUrl: "",
  homeWifiSSIDs: [],
  enabled: false,
};

interface StatusDisplayProps {
  currentSSID: string | null;
  connectedToWifi: boolean;
  isUsingLocalUrl: boolean;
  locationBlocked: boolean;
  onOpenLocationSettings: () => void;
  t: (key: string) => string;
}

function StatusDisplay({
  currentSSID,
  connectedToWifi,
  isUsingLocalUrl,
  locationBlocked,
  onOpenLocationSettings,
  t,
}: StatusDisplayProps): React.ReactElement {
  const wifiStatus = currentSSID
    ? currentSSID
    : connectedToWifi
      ? t("home.settings.network.ssid_hidden")
      : t("home.settings.network.not_connected");
  const urlType = isUsingLocalUrl
    ? t("home.settings.network.local")
    : t("home.settings.network.remote");
  const urlTypeColor = isUsingLocalUrl ? "text-green-500" : "text-blue-500";

  return (
    <View className='px-4 py-2 bg-neutral-900 rounded-xl mt-4'>
      <View className='flex-row justify-between items-center py-1'>
        <Text className='text-neutral-400'>
          {t("home.settings.network.current_wifi")}
        </Text>
        <Text>{wifiStatus}</Text>
      </View>
      <View className='flex-row justify-between items-center py-1'>
        <Text className='text-neutral-400'>
          {t("home.settings.network.using_url")}
        </Text>
        <Text className={urlTypeColor}>{urlType}</Text>
      </View>

      {locationBlocked && (
        <View className='mt-2 pt-2 border-t border-neutral-800'>
          <Text className='text-xs text-amber-400'>
            {t("home.settings.network.location_off_description")}
          </Text>
          <TouchableOpacity
            onPress={onOpenLocationSettings}
            className='mt-2 self-start'
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text className='text-xs text-blue-400 font-semibold'>
              {t("home.settings.network.open_location_settings")}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

export function LocalNetworkSettings(): React.ReactElement | null {
  const { t } = useTranslation();
  const { permissionStatus, requestPermission } = useWifiSSID();
  const { isUsingLocalUrl, currentSSID, connectedToWifi, refreshUrlState } =
    useServerUrl();

  // On Android an unrevealed SSID means Location services are off.
  const locationBlocked =
    permissionStatus === "granted" && connectedToWifi && !currentSSID;

  const handleOpenLocationSettings = useCallback(() => {
    openLocationSettings();
  }, []);

  const remoteUrl = storage.getString("serverUrl");
  const [config, setConfig] = useState<LocalNetworkConfig>(DEFAULT_CONFIG);
  // Committed on blur: refreshUrlState must not run on half-typed values.
  const [localUrlDraft, setLocalUrlDraft] = useState<string>(
    DEFAULT_CONFIG.localUrl,
  );

  useEffect(() => {
    if (remoteUrl) {
      const existingConfig = getServerLocalConfig(remoteUrl);
      if (existingConfig) {
        setConfig(existingConfig);
        setLocalUrlDraft(existingConfig.localUrl);
      } else {
        // Do not carry the previously selected server's values over.
        setConfig(DEFAULT_CONFIG);
        setLocalUrlDraft(DEFAULT_CONFIG.localUrl);
      }
    }
  }, [remoteUrl]);

  const saveConfig = useCallback(
    (newConfig: LocalNetworkConfig) => {
      if (!remoteUrl) return;
      setConfig(newConfig);
      updateServerLocalConfig(remoteUrl, newConfig);
      refreshUrlState();
    },
    [remoteUrl, refreshUrlState],
  );

  const handleToggleEnabled = useCallback(
    async (enabled: boolean) => {
      if (enabled && permissionStatus !== "granted") {
        const granted = await requestPermission();
        if (!granted) {
          toast.error(t("home.settings.network.permission_denied"));
          return;
        }
      }
      saveConfig({ ...config, enabled });
    },
    [config, permissionStatus, requestPermission, saveConfig, t],
  );

  const handleLocalUrlCommit = useCallback(
    (input: string, resolved: boolean) => {
      // Without a server's answer, only a URL that names its scheme is kept: a bare
      // 192.168.1.10 as the API base path crashed the app at launch.
      const localUrl =
        resolved || input === "" ? input : getExplicitServerUrl(input);
      if (localUrl === null) {
        toast.error(t("home.settings.network.local_url_not_saved"));
        return;
      }
      saveConfig({ ...config, localUrl });
      // Kept although nobody answered, so say it was saved: "Server unreachable"
      // alone reads as a refusal. Only once the store holds it: a server not in the
      // saved list stores nothing.
      if (
        !resolved &&
        localUrl !== "" &&
        localUrl !== config.localUrl &&
        remoteUrl &&
        getServerLocalConfig(remoteUrl)?.localUrl === localUrl
      ) {
        setLocalUrlDraft(localUrl);
        toast.info(t("home.settings.network.local_url_saved_unanswered"));
      }
    },
    [config, remoteUrl, saveConfig, t],
  );

  const handleAddCurrentNetwork = useCallback(() => {
    if (!currentSSID) {
      toast.error(t("home.settings.network.no_wifi_connected"));
      return;
    }
    if (config.homeWifiSSIDs.includes(currentSSID)) {
      toast.info(t("home.settings.network.network_already_added"));
      return;
    }
    saveConfig({
      ...config,
      homeWifiSSIDs: [...config.homeWifiSSIDs, currentSSID],
    });
    toast.success(t("home.settings.network.network_added"));
  }, [config, currentSSID, saveConfig, t]);

  const handleRemoveNetwork = useCallback(
    (ssidToRemove: string) => {
      saveConfig({
        ...config,
        homeWifiSSIDs: config.homeWifiSSIDs.filter((s) => s !== ssidToRemove),
      });
    },
    [config, saveConfig],
  );

  if (!remoteUrl) return null;

  // ServerUrlProvider does not switch to an unusable saved local URL.
  const localUrlUnusable =
    config.localUrl !== "" && !isHttpUrl(config.localUrl);

  const addNetworkButtonText = currentSSID
    ? t("home.settings.network.add_current_network", { ssid: currentSSID })
    : t("home.settings.network.not_connected_to_wifi");

  return (
    <View>
      <ListGroup title={t("home.settings.network.local_network")}>
        <ListItem
          title={t("home.settings.network.auto_switch_enabled")}
          subtitle={t("home.settings.network.auto_switch_description")}
        >
          <SettingSwitch
            value={config.enabled}
            onValueChange={handleToggleEnabled}
          />
        </ListItem>
      </ListGroup>

      {config.enabled && (
        <View className='pt-4'>
          {/* Not a ListGroup: its card clips what sits under the input. */}
          <View>
            <Text className='ml-4 mb-1 uppercase text-[#8E8D91] text-xs'>
              {t("home.settings.network.local_url")}
            </Text>
            <ServerUrlField
              value={localUrlDraft}
              onChangeText={setLocalUrlDraft}
              onCommit={handleLocalUrlCommit}
              probe={jellyfinProbe}
              placeholder={t("home.settings.network.local_url_placeholder")}
            />
            {localUrlUnusable && (
              <Text className='text-xs text-amber-400 mt-2 px-4'>
                {t("home.settings.network.local_url_unusable")}
              </Text>
            )}
            <Text className='text-[#8E8D91] text-xs mt-2 px-4'>
              {t("home.settings.network.local_url_hint")}
            </Text>
          </View>

          <ListGroup
            title={t("home.settings.network.home_wifi_networks")}
            className='mt-4'
          >
            {config.homeWifiSSIDs.map((wifiSSID) => (
              <ListItem key={wifiSSID} title={wifiSSID}>
                <TouchableOpacity
                  onPress={() => handleRemoveNetwork(wifiSSID)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name='close-circle' size={22} color='#EF4444' />
                </TouchableOpacity>
              </ListItem>
            ))}
            {config.homeWifiSSIDs.length === 0 && (
              <ListItem
                title={t("home.settings.network.no_networks_configured")}
                subtitle={t("home.settings.network.add_network_hint")}
              />
            )}
          </ListGroup>

          {!locationBlocked && (
            <View className='py-2'>
              <Button
                onPress={handleAddCurrentNetwork}
                disabled={!currentSSID || permissionStatus !== "granted"}
              >
                {addNetworkButtonText}
              </Button>
            </View>
          )}

          <StatusDisplay
            currentSSID={currentSSID}
            connectedToWifi={connectedToWifi}
            isUsingLocalUrl={isUsingLocalUrl}
            locationBlocked={locationBlocked}
            onOpenLocationSettings={handleOpenLocationSettings}
            t={t}
          />
        </View>
      )}

      {permissionStatus === "denied" && (
        <View className='py-2'>
          <Text className='text-xs text-red-500'>
            {t("home.settings.network.permission_denied_explanation")}
          </Text>
        </View>
      )}
    </View>
  );
}
