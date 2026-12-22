import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { toast } from "sonner-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL } from "@/design/motion";
import { layout, sizes } from "@/design/space";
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
import { ServerUrlField } from "../../components/common/ServerUrlField";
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

  return (
    <View style={styles.block}>
      <ListGroup>
        <ListItem
          title={t("home.settings.network.current_wifi")}
          value={wifiStatus}
        />
        <ListItem
          title={t("home.settings.network.using_url")}
          value={urlType}
        />
      </ListGroup>
      {locationBlocked && (
        <>
          <TideText variant='secondary' color='waiting' style={styles.text}>
            {t("home.settings.network.location_off_description")}
          </TideText>
          <Button
            label={t("home.settings.network.open_location_settings")}
            variant='secondary'
            onPress={onOpenLocationSettings}
          />
        </>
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
    <View style={styles.groups}>
      <ListGroup
        title={t("home.settings.network.local_network")}
        description={
          permissionStatus === "denied"
            ? t("home.settings.network.permission_denied_explanation")
            : undefined
        }
      >
        <ListItem
          title={t("home.settings.network.auto_switch_enabled")}
          subtitle={t("home.settings.network.auto_switch_description")}
        >
          <SettingSwitch
            accessibilityLabel={t("home.settings.network.auto_switch_enabled")}
            value={config.enabled}
            onValueChange={handleToggleEnabled}
          />
        </ListItem>
      </ListGroup>

      {config.enabled && (
        <>
          <View style={styles.block}>
            <ServerUrlField
              value={localUrlDraft}
              onChangeText={setLocalUrlDraft}
              onCommit={handleLocalUrlCommit}
              probe={jellyfinProbe}
              label={t("home.settings.network.local_url")}
              placeholder={t("home.settings.network.local_url_placeholder")}
            />
            {localUrlUnusable && (
              <TideText variant='secondary' color='waiting' style={styles.text}>
                {t("home.settings.network.local_url_unusable")}
              </TideText>
            )}
            <TideText variant='caption' color='text3' style={styles.text}>
              {t("home.settings.network.local_url_hint")}
            </TideText>
          </View>

          <ListGroup title={t("home.settings.network.home_wifi_networks")}>
            {config.homeWifiSSIDs.map((wifiSSID) => (
              <ListItem key={wifiSSID} title={wifiSSID}>
                <PressableScale
                  onPress={() => handleRemoveNetwork(wifiSSID)}
                  scale={PRESS_SCALE_SMALL}
                  style={styles.remove}
                  hitSlop={REMOVE_SLOP}
                  accessibilityRole='button'
                  accessibilityLabel={`${t("common.remove")} ${wifiSSID}`}
                >
                  <TideIcon name='close' size={14} color={tide.text2} />
                </PressableScale>
              </ListItem>
            ))}
            {config.homeWifiSSIDs.length === 0 && (
              <ListItem
                title={t("home.settings.network.no_networks_configured")}
                subtitle={t("home.settings.network.add_network_hint")}
              />
            )}
            {!locationBlocked && (
              <ListItem
                title={addNetworkButtonText}
                textColor='accent'
                onPress={handleAddCurrentNetwork}
                disabled={!currentSSID || permissionStatus !== "granted"}
              />
            )}
          </ListGroup>

          <StatusDisplay
            currentSSID={currentSSID}
            connectedToWifi={connectedToWifi}
            isUsingLocalUrl={isUsingLocalUrl}
            locationBlocked={locationBlocked}
            onOpenLocationSettings={handleOpenLocationSettings}
            t={t}
          />
        </>
      )}
    </View>
  );
}

/** Low, so the row keeps its height; the slop makes up a full target. */
const REMOVE_HEIGHT = 32;
const REMOVE_SLOP = {
  top: (sizes.minTarget - REMOVE_HEIGHT) / 2,
  bottom: (sizes.minTarget - REMOVE_HEIGHT) / 2,
};

const styles = StyleSheet.create({
  groups: { gap: layout.sectionGapAbove },
  block: { gap: 8 },
  text: { marginHorizontal: 4 },
  remove: {
    width: sizes.minTarget,
    height: REMOVE_HEIGHT,
    marginRight: -14,
    alignItems: "center",
    justifyContent: "center",
  },
});
