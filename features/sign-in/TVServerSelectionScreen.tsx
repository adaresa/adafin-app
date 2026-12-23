import { t } from "i18next";
import type React from "react";
import { useMemo } from "react";
import { Alert } from "react-native";
import { useMMKVString } from "react-native-mmkv";
import { TVText } from "@/components/tv/TVText";
import { AdafinMark } from "@/design/components/AdafinMark";
import { scaleSize } from "@/utils/scaleSize";
import type { SavedServer } from "@/utils/secureCredentials";
import { TVCircleButton, TVCircleRow } from "./TVCircleButton";
import { TVSignInPage } from "./TVSignInPage";

interface TVServerSelectionScreenProps {
  onServerSelect: (server: SavedServer) => void;
  onAddServer: () => void;
  onDeleteServer: (server: SavedServer) => void;
  disabled?: boolean;
}

export const TVServerSelectionScreen: React.FC<
  TVServerSelectionScreenProps
> = ({ onServerSelect, onAddServer, onDeleteServer, disabled = false }) => {
  const [saved] = useMMKVString("previousServers");
  const servers = useMemo(() => {
    try {
      return JSON.parse(saved || "[]") as SavedServer[];
    } catch {
      return [];
    }
  }, [saved]);

  const askToDelete = (server: SavedServer) =>
    Alert.alert(
      t("server.remove_server"),
      t("server.remove_server_description", {
        server: server.name || server.address,
      }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: () => onDeleteServer(server),
        },
      ],
    );

  return (
    <TVSignInPage
      wide
      mark={<AdafinMark size={scaleSize(150)} />}
      title='Adafin'
      message={
        servers.length > 0
          ? t("server.select_your_server")
          : t("server.add_server_to_get_started")
      }
    >
      <TVCircleRow>
        {servers.map((server, index) => {
          const address = server.address.replace(/^https?:\/\//, "");
          const name = server.name || address;
          return (
            <TVCircleButton
              key={server.address}
              label={name}
              detail={server.name ? address : undefined}
              onPress={() => onServerSelect(server)}
              onLongPress={() => askToDelete(server)}
              hasTVPreferredFocus={index === 0}
              disabled={disabled}
            >
              <TVText variant='display'>{name.charAt(0).toUpperCase()}</TVText>
            </TVCircleButton>
          );
        })}
        <TVCircleButton
          icon='add'
          label={t("server.add_server")}
          onPress={onAddServer}
          hasTVPreferredFocus={servers.length === 0}
          disabled={disabled}
        />
      </TVCircleRow>
    </TVSignInPage>
  );
};
