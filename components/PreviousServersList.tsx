import type React from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import { useMMKVString } from "react-native-mmkv";
import { tide } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { useSavedAccountPrompts } from "@/features/sign-in/useSavedAccountPrompts";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { useJellyfin } from "@/providers/JellyfinProvider";
import { writeErrorLog } from "@/utils/log";
import {
  getPreviousServers,
  getServerCustomHeaders,
  type SavedServer,
  updateServerCustomHeaders,
} from "@/utils/secureCredentials";
import { serverLine } from "@/utils/serverUrl/serverLine";
import { CustomHeaderSheet } from "../features/settings/CustomHeaderSheet";
import { AccountsSheet } from "./AccountsSheet";
import { ListGroup } from "./list/ListGroup";
import { ListItem } from "./list/ListItem";

interface PreviousServersListProps {
  onServerSelect: (server: SavedServer) => void;
  onQuickLogin?: (serverUrl: string, userId: string) => Promise<void>;
  onPasswordLogin?: (
    serverUrl: string,
    username: string,
    password: string,
  ) => Promise<void>;
  onAddAccount?: (server: SavedServer) => void;
}

export const PreviousServersList: React.FC<PreviousServersListProps> = ({
  onServerSelect,
  onQuickLogin,
  onPasswordLogin,
  onAddAccount,
}) => {
  const [_previousServers, setPreviousServers] =
    useMMKVString("previousServers");
  const [accountsSheetOpen, setAccountsSheetOpen] = useState(false);
  const [selectedServer, setSelectedServer] = useState<SavedServer | null>(
    null,
  );

  const previousServers = useMemo(() => {
    return JSON.parse(_previousServers || "[]") as SavedServer[];
  }, [_previousServers]);

  const { t } = useTranslation();
  const { showModal, hideModal } = useGlobalModal();
  const { removeSavedServer } = useJellyfin();

  const refreshServers = () => {
    const servers = getPreviousServers();
    setPreviousServers(JSON.stringify(servers));
  };

  const { signIn, busy, prompts } = useSavedAccountPrompts({
    onQuickLogin,
    onPasswordLogin,
    onServerSelect,
    onForgotten: refreshServers,
  });
  const loadingServer = busy?.server.address ?? null;

  const handleServerPress = async (server: SavedServer) => {
    if (loadingServer) return; // Prevent double-tap

    const accountCount = server.accounts?.length || 0;

    if (accountCount === 0) {
      onServerSelect(server);
    } else {
      setSelectedServer(server);
      setAccountsSheetOpen(true);
    }
  };

  const handleRemoveServer = useCallback(
    async (serverUrl: string) => {
      await removeSavedServer(serverUrl);
      refreshServers();
    },
    [removeSavedServer, setPreviousServers],
  );

  // One by one, or their sign-ins would stay in the keychain and on the servers.
  const handleRemoveAll = async () => {
    for (const { address } of previousServers) {
      try {
        await removeSavedServer(address);
      } catch (error) {
        writeErrorLog("Removing a saved server failed", error);
      }
    }
    refreshServers();
  };

  // The only way to a saved server's proxy headers: Settings → Network needs the connection that fails.
  const handleEditHeaders = useCallback(
    (serverUrl: string) => {
      showModal(
        <CustomHeaderSheet
          initialHeaders={getServerCustomHeaders(serverUrl)}
          onCommit={(headers) => updateServerCustomHeaders(serverUrl, headers)}
          onClose={hideModal}
        />,
      );
    },
    [showModal, hideModal],
  );

  const renderRightActions = useCallback(
    (
      serverUrl: string,
      swipeableRef: React.RefObject<SwipeableMethods | null>,
    ) => (
      <View style={styles.actions}>
        <TouchableOpacity
          onPress={() => {
            swipeableRef.current?.close();
            handleEditHeaders(serverUrl);
          }}
          style={[styles.action, styles.edit]}
          accessibilityLabel={t("custom_headers.title")}
        >
          <TideIcon name='key' size={20} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => {
            swipeableRef.current?.close();
            handleRemoveServer(serverUrl);
          }}
          style={[styles.action, styles.remove]}
          accessibilityLabel={t("server.remove_server")}
        >
          <TideIcon name='trash' size={20} color={tide.bg} />
        </TouchableOpacity>
      </View>
    ),
    [handleEditHeaders, handleRemoveServer, t],
  );

  const getServerSubtitle = (server: SavedServer): string | undefined => {
    const accountCount = server.accounts?.length || 0;

    if (accountCount > 1) {
      return t("server.accounts_count", { count: accountCount });
    }
    if (accountCount === 1) {
      return `${server.accounts[0].username} • ${t("server.saved")}`;
    }
    return server.name ? serverLine(server.address) : undefined;
  };

  const getSecurityIcon = (server: SavedServer): TideIconName | null => {
    const accountCount = server.accounts?.length || 0;
    if (accountCount === 0) return null;

    if (accountCount > 1) {
      return "switchAccount";
    }

    const account = server.accounts[0];
    switch (account.securityType) {
      case "pin":
        return "keypad";
      case "password":
        return "lock";
      default:
        return null;
    }
  };

  if (!previousServers.length) return null;

  return (
    <View>
      <ListGroup title={t("server.previous_servers")} style={styles.list}>
        {previousServers.map((s) => (
          <ServerItem
            key={s.address}
            server={s}
            loadingServer={loadingServer}
            onPress={() => handleServerPress(s)}
            renderRightActions={renderRightActions}
            onEditHeaders={() => handleEditHeaders(s.address)}
            onRemove={() => handleRemoveServer(s.address)}
            subtitle={getServerSubtitle(s)}
            securityIcon={getSecurityIcon(s)}
          />
        ))}
        <ListItem
          onPress={handleRemoveAll}
          title={t("server.clear_button")}
          textColor='red'
        />
      </ListGroup>
      <TideText variant='caption' color='text3' style={styles.hint}>
        {t("server.swipe_for_options")}
      </TideText>

      <AccountsSheet
        open={accountsSheetOpen}
        setOpen={setAccountsSheetOpen}
        server={selectedServer}
        onAccountSelect={(account) => {
          if (selectedServer) {
            void signIn(selectedServer, account);
          }
        }}
        onAddAccount={() => {
          if (selectedServer && onAddAccount) {
            onAddAccount(selectedServer);
          }
        }}
        onAccountDeleted={refreshServers}
      />

      {prompts}
    </View>
  );
};

interface ServerItemProps {
  server: SavedServer;
  loadingServer: string | null;
  onPress: () => void;
  renderRightActions: (
    serverUrl: string,
    swipeableRef: React.RefObject<SwipeableMethods | null>,
  ) => React.ReactNode;
  /** The swipe's two buttons, for a screen reader, which can't swipe the row. */
  onEditHeaders: () => void;
  onRemove: () => void;
  subtitle?: string;
  securityIcon: TideIconName | null;
}

const ServerItem: React.FC<ServerItemProps> = ({
  server,
  loadingServer,
  onPress,
  renderRightActions,
  onEditHeaders,
  onRemove,
  subtitle,
  securityIcon,
}) => {
  const { t } = useTranslation();
  const swipeableRef = useRef<SwipeableMethods>(null);
  const hasAccounts = server.accounts?.length > 0;

  return (
    <ReanimatedSwipeable
      ref={swipeableRef}
      renderRightActions={() =>
        renderRightActions(server.address, swipeableRef)
      }
      overshootRight={false}
    >
      {/* Opaque: the swipe's buttons wait behind the row. */}
      <View style={styles.row}>
        <ListItem
          onPress={onPress}
          title={server.name || serverLine(server.address)}
          subtitle={subtitle}
          showArrow={loadingServer !== server.address}
          disabled={loadingServer === server.address}
          accessibilityActions={[
            { name: "headers", label: t("custom_headers.title") },
            { name: "delete", label: t("server.remove_server") },
          ]}
          onAccessibilityAction={({ nativeEvent }) =>
            nativeEvent.actionName === "delete" ? onRemove() : onEditHeaders()
          }
        >
          {loadingServer === server.address ? (
            <ActivityIndicator size='small' color={tide.text2} />
          ) : hasAccounts && securityIcon ? (
            <TideIcon name={securityIcon} size={16} color={tide.text2} />
          ) : null}
        </ListItem>
      </View>
    </ReanimatedSwipeable>
  );
};

const styles = StyleSheet.create({
  list: { marginTop: 28 },
  hint: { marginTop: 8, marginLeft: 16 },
  row: { backgroundColor: tide.surface },
  actions: { flexDirection: "row" },
  action: {
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  edit: { backgroundColor: tide.surface3 },
  remove: { backgroundColor: tide.danger },
});
