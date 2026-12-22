import type React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { useJellyfinDiscovery } from "@/hooks/useJellyfinDiscovery";
import { ListGroup } from "./list/ListGroup";
import { ListItem } from "./list/ListItem";

interface Props {
  onServerSelect?: (server: { address: string; serverName?: string }) => void;
}

const JellyfinServerDiscovery: React.FC<Props> = ({ onServerSelect }) => {
  const { servers, isSearching, startDiscovery } = useJellyfinDiscovery();
  const { t } = useTranslation();

  return (
    <View style={styles.groups}>
      <ListGroup>
        <ListItem
          onPress={startDiscovery}
          title={t(
            isSearching
              ? "server.searching"
              : "server.search_for_local_servers",
          )}
          showArrow={!isSearching}
        />
      </ListGroup>

      {servers.length ? (
        <ListGroup title={t("server.servers")}>
          {servers.map((server) => (
            <ListItem
              key={server.address}
              onPress={() =>
                onServerSelect?.({
                  address: server.address,
                  serverName: server.serverName,
                })
              }
              title={server.serverName || server.address}
              subtitle={server.serverName ? server.address : undefined}
              showArrow
            />
          ))}
        </ListGroup>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({ groups: { gap: 16 } });

export default JellyfinServerDiscovery;
