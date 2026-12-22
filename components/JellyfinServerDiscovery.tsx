import type React from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useJellyfinDiscovery } from "@/hooks/useJellyfinDiscovery";
import { ListGroup } from "./list/ListGroup";
import { ListItem } from "./list/ListItem";

interface Props {
  /** More rows, after the servers found. */
  children?: ReactNode;
  onServerSelect?: (server: { address: string; serverName?: string }) => void;
}

const JellyfinServerDiscovery: React.FC<Props> = ({
  onServerSelect,
  children,
}) => {
  const { servers, isSearching, startDiscovery } = useJellyfinDiscovery();
  const { t } = useTranslation();

  return (
    <ListGroup>
      <ListItem
        onPress={startDiscovery}
        title={t(
          isSearching ? "server.searching" : "server.search_for_local_servers",
        )}
        showArrow={!isSearching}
      />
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
      {children}
    </ListGroup>
  );
};

export default JellyfinServerDiscovery;
