import { getSystemApi } from "@jellyfin/sdk/lib/utils/api";
import axios from "axios";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { t } from "i18next";
import { useAtom, useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { useMMKVString } from "react-native-mmkv";
import { toast } from "sonner-native";
import { Text } from "@/components/common/Text";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { useTVMenuKeyInterception } from "@/hooks/useTVBackPress";
import { apiAtom, useJellyfin, userAtom } from "@/providers/JellyfinProvider";
import { selectedTVServerAtom } from "@/utils/atoms/selectedTVServer";
import type { CustomHeader } from "@/utils/customHeaders";
import {
  checkJellyfinServer,
  ServerTooOldError,
} from "@/utils/jellyfin/checkServer";
import { writeErrorLog } from "@/utils/log";
import { scaleSize } from "@/utils/scaleSize";
import {
  type AccountSecurityType,
  getPreviousServers,
  removeServerFromList,
  type SavedServer,
  type SavedServerAccount,
} from "@/utils/secureCredentials";
import { TVAddServerForm } from "./TVAddServerForm";
import { TVAddUserForm } from "./TVAddUserForm";
import { TVPasswordEntryModal } from "./TVPasswordEntryModal";
import { TVPINEntryModal } from "./TVPINEntryModal";
import { TVQRCodeDisplay } from "./TVQRCodeDisplay";
import { TVSaveAccountModal } from "./TVSaveAccountModal";
import { TVServerSelectionScreen } from "./TVServerSelectionScreen";
import { TVUserSelectionScreen } from "./TVUserSelectionScreen";

type TVLoginScreen =
  | "server-selection"
  | "qr-code-display"
  | "loading"
  | "user-selection"
  | "add-server"
  | "add-user";

export const TVLogin: React.FC = () => {
  const typography = useScaledTVTypography();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const navigation = useNavigation();
  const params = useLocalSearchParams();
  const {
    setServer,
    login,
    removeServer,
    initiateQuickConnect,
    quickConnectStatus,
    stopQuickConnectPolling,
    loginWithSavedCredential,
    loginWithPassword,
    saveCurrentAccount,
  } = useJellyfin();

  const {
    apiUrl: _apiUrl,
    username: _username,
    password: _password,
  } = params as { apiUrl: string; username: string; password: string };

  const [selectedTVServer, setSelectedTVServer] = useAtom(selectedTVServerAtom);
  const [_previousServers, setPreviousServers] =
    useMMKVString("previousServers");

  const previousServers = useMemo(() => {
    try {
      return JSON.parse(_previousServers || "[]") as SavedServer[];
    } catch {
      return [];
    }
  }, [_previousServers]);

  const [currentScreen, setCurrentScreen] =
    useState<TVLoginScreen>("server-selection");
  // No interception on server-selection so that it can go back to home screen on tvOS
  useTVMenuKeyInterception(currentScreen !== "server-selection");

  const [currentServer, setCurrentServer] = useState<SavedServer | null>(null);
  const [serverName, setServerName] = useState<string>("");

  const [loadingServerCheck, setLoadingServerCheck] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);

  const [showSaveModal, setShowSaveModal] = useState(false);
  const [pendingLogin, setPendingLogin] = useState<{
    username: string;
    password: string;
  } | null>(null);

  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [selectedAccount, setSelectedAccount] =
    useState<SavedServerAccount | null>(null);

  // Track if any modal is open to disable background focus
  const isAnyModalOpen =
    showSaveModal || pinModalVisible || passwordModalVisible;

  // The Quick Connect code on screen while the server waits for a phone to
  // approve it.
  const [quickConnectCode, setQuickConnectCode] = useState<string | null>(null);
  const [quickConnectServerId, setQuickConnectServerId] = useState<string>();
  // The save-account sheet was opened for Quick Connect, not for a password.
  const [quickConnectSaveAsked, setQuickConnectSaveAsked] = useState(false);
  // A start on its way, and the number of the latest one.
  const startingRef = useRef(false);
  const startRef = useRef(0);
  // How to protect the account once the phone has approved the code.
  const [quickConnectSave, setQuickConnectSave] = useState<{
    securityType: AccountSecurityType;
    pinCode?: string;
  } | null>(null);

  const refreshServers = () => {
    const servers = getPreviousServers();
    setPreviousServers(JSON.stringify(servers));
  };

  // Reopen the server picked last time, if it is still saved
  useEffect(() => {
    if (selectedTVServer) {
      const server = previousServers.find(
        (s) => s.address === selectedTVServer.address,
      );
      if (server) {
        setCurrentServer(server);
        setServerName(selectedTVServer.name || "");
        setCurrentScreen("user-selection");
      } else {
        setSelectedTVServer(null);
      }
    }
  }, []);

  // The session only exists once the phone approves the code, so a Quick
  // Connect sign-in that asked to be saved is saved then.
  // Only a sign-in made from the code screen: the protection was chosen for
  // that code, and a saved account opened later must keep its own.
  useEffect(() => {
    if (!user || !quickConnectSave || currentScreen !== "qr-code-display")
      return;
    saveCurrentAccount({ ...quickConnectSave, serverName }).catch((error) => {
      writeErrorLog(
        `Failed to save the Quick Connect account: ${error?.message ?? error}`,
      );
      toast.error(t("save_account.not_saved"));
    });
    setQuickConnectSave(null);
  }, [user, quickConnectSave, currentScreen, saveCurrentAccount, serverName]);

  useEffect(() => {
    return () => {
      stopQuickConnectPolling();
    };
  }, [stopQuickConnectPolling]);

  useEffect(() => {
    (async () => {
      if (_apiUrl) {
        await setServer({ address: _apiUrl });
      }
    })();
  }, [_apiUrl]);

  // Credentials in the URL sign in once the server is set
  useEffect(() => {
    if (api?.basePath && _apiUrl && _username && _password) {
      login(_username, _password);
    }
  }, [api?.basePath, _apiUrl, _username, _password]);

  useEffect(() => {
    navigation.setOptions({
      headerTitle: serverName,
      headerShown: false,
    });
  }, [serverName, navigation]);

  const handleConnect = useCallback(
    async (url: string, headers?: CustomHeader[]) => {
      setLoadingServerCheck(true);
      try {
        const result = await checkJellyfinServer(
          url.trim().replace(/\/$/, ""),
          headers,
        );
        if (!result) {
          Alert.alert(
            t("login.connection_failed"),
            t("login.could_not_connect_to_server"),
          );
          return;
        }
        setServerName(result.name);
        await setServer({ address: result.url });

        refreshServers();

        const servers = getPreviousServers();
        const server = servers.find((s) => s.address === result.url);

        if (server) {
          setCurrentServer(server);
          setSelectedTVServer({ address: result.url, name: result.name });
          setCurrentScreen("user-selection");
        }
      } catch (error) {
        if (error instanceof ServerTooOldError) {
          Alert.alert(
            t("login.too_old_server_text"),
            t("login.too_old_server_description"),
          );
          return;
        }
        if (__DEV__) console.error("[TVLogin] Error in handleConnect:", error);
      } finally {
        setLoadingServerCheck(false);
      }
    },
    [setServer, setSelectedTVServer],
  );

  const handleServerSelect = (server: SavedServer) => {
    setCurrentServer(server);
    setServerName(server.name || "");
    setSelectedTVServer({ address: server.address, name: server.name });
    setCurrentScreen("user-selection");
  };

  // Back from user selection
  const handleChangeServer = () => {
    setSelectedTVServer(null);
    setCurrentServer(null);
    setServerName("");
    removeServer();
    setCurrentScreen("server-selection");
  };

  const handleDeleteServer = async (server: SavedServer) => {
    await removeServerFromList(server.address);
    refreshServers();
    if (selectedTVServer?.address === server.address) {
      setSelectedTVServer(null);
      setCurrentServer(null);
    }
  };

  const signInSaved = async (serverUrl: string, userId: string) => {
    setCurrentScreen("loading");
    setLoading(true);
    try {
      await loginWithSavedCredential(serverUrl, userId);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : t("server.session_expired");
      const isSessionExpired = errorMessage.includes(
        t("server.session_expired"),
      );
      Alert.alert(
        isSessionExpired
          ? t("server.session_expired")
          : t("login.connection_failed"),
        isSessionExpired ? t("server.please_login_again") : errorMessage,
        [
          {
            text: t("common.ok"),
            onPress: () => setCurrentScreen("user-selection"),
          },
        ],
      );
    } finally {
      setLoading(false);
    }
  };

  const handleUserSelect = async (account: SavedServerAccount) => {
    if (!currentServer) return;

    switch (account.securityType) {
      case "none":
        await signInSaved(currentServer.address, account.userId);
        break;

      case "pin":
        setSelectedAccount(account);
        setPinModalVisible(true);
        break;

      case "password":
        setSelectedAccount(account);
        setPasswordModalVisible(true);
        break;
    }
  };

  const handlePinSuccess = async () => {
    setPinModalVisible(false);
    if (currentServer && selectedAccount) {
      await signInSaved(currentServer.address, selectedAccount.userId);
    }
    setSelectedAccount(null);
  };

  const handlePasswordSubmit = async (password: string) => {
    if (currentServer && selectedAccount) {
      setCurrentScreen("loading");
      setLoading(true);
      try {
        await loginWithPassword(
          currentServer.address,
          selectedAccount.username,
          password,
        );
      } catch {
        Alert.alert(
          t("login.connection_failed"),
          t("login.invalid_username_or_password"),
          [
            {
              text: t("common.ok"),
              onPress: () => setCurrentScreen("user-selection"),
            },
          ],
        );
      } finally {
        setLoading(false);
      }
    }
    setPasswordModalVisible(false);
    setSelectedAccount(null);
  };

  const handleForgotPIN = async () => {
    setSelectedAccount(null);
    setPinModalVisible(false);
  };

  // From the add-user form
  const handleLogin = async (
    username: string,
    password: string,
    saveAccount: boolean,
  ) => {
    if (!currentServer) return;
    setQuickConnectSave(null);

    if (saveAccount) {
      setPendingLogin({ username, password });
      setShowSaveModal(true);
    } else {
      await performLogin(username, password);
    }
  };

  const performLogin = async (
    username: string,
    password: string,
    options?: {
      saveAccount?: boolean;
      securityType?: AccountSecurityType;
      pinCode?: string;
    },
  ) => {
    setLoading(true);
    try {
      await login(username, password, serverName, options);
    } catch (error) {
      if (error instanceof Error) {
        Alert.alert(t("login.connection_failed"), error.message);
      } else {
        Alert.alert(
          t("login.connection_failed"),
          t("login.an_unexpected_error_occurred"),
        );
      }
    } finally {
      setLoading(false);
      setPendingLogin(null);
    }
  };

  const handleSaveAccountConfirm = async (
    securityType: AccountSecurityType,
    pinCode?: string,
  ) => {
    setShowSaveModal(false);

    if (quickConnectSaveAsked) {
      setQuickConnectSaveAsked(false);
      setQuickConnectSave({ securityType, pinCode });
      await startQuickConnect();
      return;
    }

    if (pendingLogin && currentServer) {
      await performLogin(pendingLogin.username, pendingLogin.password, {
        saveAccount: true,
        securityType,
        pinCode,
      });
    }
  };

  // Quick Connect: the server hands out a code, the QR screen shows it with
  // the server's id, and the provider polls until a signed-in device approves
  // it.
  const startQuickConnect = async () => {
    // One start at a time, and only the latest counts: going back or asking
    // again leaves a start still on its way behind.
    if (startingRef.current) return;
    startingRef.current = true;
    const start = ++startRef.current;
    try {
      const code = await initiateQuickConnect();
      // A start overtaken by going back: the provider started polling its
      // code as it came in, and nobody sees that code.
      if (start !== startRef.current) {
        stopQuickConnectPolling();
        return;
      }
      if (!code) {
        setQuickConnectSave(null);
        return;
      }
      setQuickConnectCode(code);
      setQuickConnectServerId(undefined);
      setCurrentScreen("qr-code-display");
      // Best effort, once the code is up: without the id the phone only skips
      // its server check.
      if (api)
        getSystemApi(api)
          .getPublicSystemInfo()
          .then(
            ({ data }) => {
              if (start === startRef.current)
                setQuickConnectServerId(data.Id ?? undefined);
            },
            () => {},
          );
    } catch (error) {
      if (start !== startRef.current) return;
      // Jellyfin refuses to start one with a 401 while it is turned off.
      Alert.alert(
        t("login.error_title"),
        axios.isAxiosError(error) && error.response?.status === 401
          ? t("companion_login.error_quick_connect_disabled", {
              server: serverName || api?.basePath,
            })
          : t("login.failed_to_initiate_quick_connect"),
      );
    } finally {
      startingRef.current = false;
    }
  };

  // With "save account" on, the protection is chosen first, as for the
  // password sign-in.
  const handleQuickConnect = async (saveAccount: boolean) => {
    if (saveAccount) {
      setQuickConnectSaveAsked(true);
      setShowSaveModal(true);
      return;
    }
    setQuickConnectSave(null);
    await startQuickConnect();
  };

  const renderScreen = () => {
    // A connected server on the selection screens means adding a user
    if (
      api?.basePath &&
      currentScreen !== "add-user" &&
      currentScreen !== "loading" &&
      currentScreen !== "qr-code-display"
    ) {
      return (
        <TVAddUserForm
          serverName={serverName}
          serverAddress={api.basePath}
          onLogin={handleLogin}
          onQuickConnect={handleQuickConnect}
          onBack={handleChangeServer}
          loading={loading}
          disabled={isAnyModalOpen}
        />
      );
    }

    switch (currentScreen) {
      case "server-selection":
        return (
          <TVServerSelectionScreen
            onServerSelect={handleServerSelect}
            onAddServer={() => setCurrentScreen("add-server")}
            onDeleteServer={handleDeleteServer}
            disabled={isAnyModalOpen}
          />
        );

      case "user-selection":
        if (!currentServer) {
          setCurrentScreen("server-selection");
          return null;
        }
        return (
          <TVUserSelectionScreen
            server={currentServer}
            onUserSelect={handleUserSelect}
            onAddUser={() => {
              // Set the server in JellyfinProvider and go to add-user
              setServer({ address: currentServer.address });
              setCurrentScreen("add-user");
            }}
            onChangeServer={handleChangeServer}
            disabled={isAnyModalOpen || loading}
          />
        );

      case "add-server":
        return (
          <TVAddServerForm
            onConnect={handleConnect}
            onBack={() => setCurrentScreen("server-selection")}
            loading={loadingServerCheck}
            disabled={isAnyModalOpen}
          />
        );

      case "qr-code-display":
        if (!quickConnectCode || !api?.basePath) {
          setCurrentScreen("add-user");
          return null;
        }
        return (
          <TVQRCodeDisplay
            serverUrl={api.basePath}
            code={quickConnectCode}
            serverId={quickConnectServerId}
            serverName={serverName}
            status={quickConnectStatus}
            onNewCode={() => {
              if (startingRef.current) return;
              stopQuickConnectPolling();
              void startQuickConnect();
            }}
            onBack={() => {
              startRef.current++;
              stopQuickConnectPolling();
              setQuickConnectCode(null);
              // The protection was chosen for this code, not for whatever
              // sign-in comes next.
              setQuickConnectSave(null);
              setCurrentScreen("add-user");
            }}
          />
        );

      case "loading":
        return (
          <View
            style={{
              flex: 1,
              backgroundColor: "#000000",
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Text
              style={{
                fontSize: typography.heading,
                fontWeight: "bold",
                color: "#FFFFFF",
                marginBottom: scaleSize(12),
              }}
            >
              {t("pairing.logging_in")}
            </Text>
            <Text
              style={{
                fontSize: typography.callout,
                color: "#9CA3AF",
              }}
            >
              {t("pairing.logging_in_description")}
            </Text>
          </View>
        );

      case "add-user":
        return (
          <TVAddUserForm
            serverName={serverName}
            serverAddress={currentServer?.address || api?.basePath || ""}
            onLogin={handleLogin}
            onQuickConnect={handleQuickConnect}
            onBack={() => {
              removeServer();
              setCurrentScreen("user-selection");
            }}
            loading={loading}
            disabled={isAnyModalOpen}
          />
        );

      default:
        return null;
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#000000" }}>
      <View style={{ flex: 1 }}>{renderScreen()}</View>

      <TVSaveAccountModal
        visible={showSaveModal}
        onClose={() => {
          setShowSaveModal(false);
          setPendingLogin(null);
          setQuickConnectSaveAsked(false);
        }}
        onSave={handleSaveAccountConfirm}
        username={
          quickConnectSaveAsked
            ? t("pairing.account_that_approves")
            : pendingLogin?.username || ""
        }
        allowPassword={!quickConnectSaveAsked}
      />

      <TVPINEntryModal
        visible={pinModalVisible}
        onClose={() => {
          setPinModalVisible(false);
          setSelectedAccount(null);
        }}
        onSuccess={handlePinSuccess}
        onForgotPIN={handleForgotPIN}
        serverUrl={currentServer?.address || ""}
        userId={selectedAccount?.userId || ""}
        username={selectedAccount?.username || ""}
      />

      <TVPasswordEntryModal
        visible={passwordModalVisible}
        onClose={() => {
          setPasswordModalVisible(false);
          setSelectedAccount(null);
        }}
        onSubmit={handlePasswordSubmit}
        username={selectedAccount?.username || ""}
      />
    </View>
  );
};
