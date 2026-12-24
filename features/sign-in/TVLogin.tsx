import { getSystemApi } from "@jellyfin/sdk/lib/utils/api";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { t } from "i18next";
import { useAtom, useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";
import { useMMKVString } from "react-native-mmkv";
import { toast } from "sonner-native";
import { QUICK_CONNECT_REQUEST_TIMEOUT_MS } from "@/constants/QuickConnect";
import { tide } from "@/design/colors";
import { resetHomeInitialFocus } from "@/features/home/useHomeInitialFocus";
import { useTVMenuKeyInterception } from "@/hooks/useTVBackPress";
import { apiAtom, useJellyfin, userAtom } from "@/providers/JellyfinProvider";
import { selectedTVServerAtom } from "@/utils/atoms/selectedTVServer";
import type { CustomHeader } from "@/utils/customHeaders";
import {
  checkJellyfinServer,
  HttpNotTriedError,
  ServerTooOldError,
} from "@/utils/jellyfin/checkServer";
import { writeErrorLog } from "@/utils/log";
import {
  type AccountSecurityType,
  deleteAccountCredential,
  getPreviousServers,
  removeServerFromList,
  type SavedServer,
  type SavedServerAccount,
} from "@/utils/secureCredentials";
import {
  alertHttpNotTried,
  alertLoginFailed,
  alertQuickConnectFailed,
  alertServerTooOld,
  alertServerUnreachable,
} from "./loginAlerts";
import { TVAddServerForm } from "./TVAddServerForm";
import { TVAddUserForm } from "./TVAddUserForm";
import { TVPasswordEntry } from "./TVPasswordEntry";
import { TVPinEntry } from "./TVPinEntry";
import { TVQRCodeDisplay } from "./TVQRCodeDisplay";
import { TVSaveAccountPanel } from "./TVSaveAccountPanel";
import { TVServerSelectionScreen } from "./TVServerSelectionScreen";
import { TVSignInPage } from "./TVSignInPage";
import { TVSignInPanel } from "./TVSignInPanel";
import { TVUserSelectionScreen } from "./TVUserSelectionScreen";

type TVLoginScreen =
  | "server-selection"
  | "qr-code-display"
  | "loading"
  | "user-selection"
  | "add-server"
  | "add-user";

export const TVLogin: React.FC = () => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const navigation = useNavigation();
  useEffect(() => resetHomeInitialFocus(), []);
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

  /** The saved account whose PIN or password is asked for. */
  const [asking, setAsking] = useState<SavedServerAccount | null>(null);

  const panelOpen = showSaveModal || asking !== null;

  const [quickConnectCode, setQuickConnectCode] = useState<string | null>(null);
  const [quickConnectServerId, setQuickConnectServerId] = useState<string>();
  const [quickConnectServerIdPending, setQuickConnectServerIdPending] =
    useState(false);
  // The save-account sheet was opened for Quick Connect, not for a password.
  const [quickConnectSaveAsked, setQuickConnectSaveAsked] = useState(false);
  // One start at a time, and only the latest counts.
  const startingRef = useRef(false);
  const startRef = useRef(0);
  const [quickConnectSave, setQuickConnectSave] = useState<{
    securityType: AccountSecurityType;
    pinCode?: string;
  } | null>(null);

  const refreshServers = () => {
    const servers = getPreviousServers();
    setPreviousServers(JSON.stringify(servers));
  };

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

  // Saved once the phone approves, and only from the code screen: a saved
  // account opened later must keep its own protection.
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
          alertServerUnreachable();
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
          alertServerTooOld();
          return;
        }
        if (error instanceof HttpNotTriedError) {
          alertHttpNotTried();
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
    if (account.securityType === "none") {
      await signInSaved(currentServer.address, account.userId);
    } else {
      setAsking(account);
    }
  };

  const handlePinSuccess = async () => {
    setAsking(null);
    if (currentServer && asking) {
      await signInSaved(currentServer.address, asking.userId);
    }
  };

  // A wrong password throws, and the panel says so.
  const handlePasswordSubmit = async (password: string) => {
    if (!currentServer || !asking) return;
    await loginWithPassword(currentServer.address, asking.username, password);
    setAsking(null);
  };

  const addUser = (address: string) => {
    void setServer({ address });
    setCurrentScreen("add-user");
  };

  const handleForgotPIN = async () => {
    if (!currentServer || !asking) return;
    await deleteAccountCredential(currentServer.address, asking.userId);
    refreshServers();
    setCurrentServer(
      getPreviousServers().find((s) => s.address === currentServer.address) ??
        currentServer,
    );
    setAsking(null);
    addUser(currentServer.address);
  };

  const handleLogin = async (
    username: string,
    password: string,
    saveAccount: boolean,
  ) => {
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
      alertLoginFailed(error);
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

    if (pendingLogin) {
      await performLogin(pendingLogin.username, pendingLogin.password, {
        saveAccount: true,
        securityType,
        pinCode,
      });
    }
  };

  const startQuickConnect = async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    const start = ++startRef.current;
    try {
      const code = await initiateQuickConnect();
      // Overtaken: the provider is already polling a code nobody sees.
      if (start !== startRef.current) {
        stopQuickConnectPolling();
        return;
      }
      if (!code) {
        setQuickConnectSave(null);
        return;
      }
      setQuickConnectServerId(undefined);
      setQuickConnectServerIdPending(true);
      setQuickConnectCode(code);
      setCurrentScreen("qr-code-display");
      // Best effort: the QR code encodes the id, so the card spins until it
      // is in instead of flashing a QR code that then changes. Without the
      // id the phone only skips its server check.
      if (!api) {
        setQuickConnectServerIdPending(false);
        return;
      }
      void getSystemApi(api)
        .getPublicSystemInfo({ timeout: QUICK_CONNECT_REQUEST_TIMEOUT_MS })
        .then(({ data }) => data?.Id ?? undefined)
        .catch(() => undefined)
        .then((serverId) => {
          if (start !== startRef.current) return;
          setQuickConnectServerId(serverId);
          setQuickConnectServerIdPending(false);
        });
    } catch (error) {
      if (start !== startRef.current) return;
      alertQuickConnectFailed(error, serverName || api?.basePath);
    } finally {
      startingRef.current = false;
    }
  };

  // With "save account" on, the protection is chosen first.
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
          disabled={panelOpen}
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
            disabled={panelOpen}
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
            onAddUser={() => addUser(currentServer.address)}
            onChangeServer={handleChangeServer}
            disabled={panelOpen || loading}
          />
        );

      case "add-server":
        return (
          <TVAddServerForm
            onConnect={handleConnect}
            onBack={() => setCurrentScreen("server-selection")}
            loading={loadingServerCheck}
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
            qrPending={quickConnectServerIdPending}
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
              setQuickConnectServerIdPending(false);
              // The protection was chosen for this code, not for whatever
              // sign-in comes next.
              setQuickConnectSave(null);
              setCurrentScreen("add-user");
            }}
          />
        );

      case "loading":
        return (
          <TVSignInPage
            title={t("pairing.logging_in")}
            message={t("pairing.logging_in_description")}
          >
            <ActivityIndicator size='large' color={tide.text} />
          </TVSignInPage>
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
            disabled={panelOpen}
          />
        );

      default:
        return null;
    }
  };

  return (
    <View style={styles.screen}>
      {renderScreen()}

      {showSaveModal ? (
        <TVSaveAccountPanel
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
      ) : null}

      {asking && currentServer ? (
        <TVSignInPanel
          title={
            asking.securityType === "pin"
              ? t("pin.enter_pin")
              : t("password.enter_password")
          }
          subtitle={asking.username}
          onBack={() => setAsking(null)}
        >
          {asking.securityType === "pin" ? (
            <TVPinEntry
              serverUrl={currentServer.address}
              userId={asking.userId}
              onSuccess={handlePinSuccess}
              onForgotPIN={() => void handleForgotPIN()}
            />
          ) : (
            <TVPasswordEntry onSubmit={handlePasswordSubmit} />
          )}
        </TVSignInPanel>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
});
