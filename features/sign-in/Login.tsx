import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { t } from "i18next";
import { useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  type NativeEventSubscription,
  Platform,
  Switch,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { toast } from "sonner-native";
import { Button } from "@/components/Button";
import { HeaderButton } from "@/components/common/HeaderButton";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import { Input } from "@/components/common/Input";
import { Text } from "@/components/common/Text";
import JellyfinServerDiscovery from "@/components/JellyfinServerDiscovery";
import { PreviousServersList } from "@/components/PreviousServersList";
import { Colors } from "@/constants/Colors";
import { QUICK_CONNECT_BROWSER_REOPEN_DELAY_MS } from "@/constants/QuickConnect";
import { CustomHeaderSheet } from "@/features/settings/CustomHeaderSheet";
import {
  alertLoginFailed,
  alertQuickConnectFailed,
  alertServerTooOld,
  alertServerUnreachable,
} from "@/features/sign-in/loginAlerts";
import { QuickConnectCodeModal } from "@/features/sign-in/QuickConnectCodeModal";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import {
  apiAtom,
  pendingAccountSaveAtom,
  useJellyfin,
  userAtom,
} from "@/providers/JellyfinProvider";
import { type CustomHeader, usableCustomHeaders } from "@/utils/customHeaders";
import {
  checkJellyfinServer,
  ServerTooOldError,
} from "@/utils/jellyfin/checkServer";
import { quickConnectPairingUrl } from "@/utils/quickConnectPairing";
import type { SavedServer } from "@/utils/secureCredentials";

// TV has no browser; its login shows a QR code for the same page instead.
const WebBrowser = !Platform.isTV ? require("expo-web-browser") : null;

// True when the user closed the browser. Android answers "opened" right away,
// so there the app coming back to the front stands in for the close.
const browserClosedByUser = async (
  url: string,
  signal: AbortSignal,
): Promise<boolean> => {
  if (Platform.OS !== "android") {
    const { type } = await WebBrowser.openBrowserAsync(url);
    return type === "cancel";
  }
  // Subscribed before the browser opens, so the trip away is never missed.
  let left = false;
  let subscription!: NativeEventSubscription;
  const back = new Promise<void>((resolve) => {
    subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") left = true;
      else if (left) resolve();
    });
  });
  const stop = () => subscription.remove();
  signal.addEventListener("abort", stop);
  try {
    await WebBrowser.openBrowserAsync(url);
    await back;
  } finally {
    stop();
    signal.removeEventListener("abort", stop);
  }
  return true;
};

export const Login: React.FC = () => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const navigation = useNavigation();
  const params = useLocalSearchParams();
  const {
    setServer,
    login,
    removeServer,
    initiateQuickConnect,
    isQuickConnectApproved,
    quickConnectStatus,
    stopQuickConnectPolling,
    loginWithSavedCredential,
    loginWithPassword,
  } = useJellyfin();
  const setPendingAccountSave = useSetAtom(pendingAccountSaveAtom);

  const {
    apiUrl: _apiUrl,
    username: _username,
    password: _password,
  } = params as { apiUrl: string; username: string; password: string };

  const [loadingServerCheck, setLoadingServerCheck] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [serverURL, setServerURL] = useState<string>(_apiUrl || "");
  const [serverName, setServerName] = useState<string>("");
  const [credentials, setCredentials] = useState<{
    username: string;
    password: string;
  }>({
    username: _username || "",
    password: _password || "",
  });

  // `undefined` keeps the server's saved headers, so half-filled rows never
  // overwrite working ones.
  const [pendingHeaders, setPendingHeaders] = useState<CustomHeader[]>([]);
  const usableHeaders = usableCustomHeaders(pendingHeaders);
  const connectHeaders = usableHeaders.length > 0 ? usableHeaders : undefined;

  const { showModal, hideModal } = useGlobalModal();
  const openHeaderSheet = useCallback(() => {
    showModal(
      <CustomHeaderSheet
        initialHeaders={pendingHeaders}
        onChange={setPendingHeaders}
        onClose={hideModal}
      />,
    );
  }, [pendingHeaders, showModal, hideModal]);

  const [quickConnectCode, setQuickConnectCode] = useState<string | null>(null);
  const [quickConnectActive, setQuickConnectActive] = useState(false);

  // Only iOS can close the browser, and it rejects when none is open.
  useEffect(() => {
    if (!user) return;
    setQuickConnectCode(null);
    WebBrowser?.dismissBrowser()?.catch(() => {});
  }, [user]);

  useEffect(() => {
    return () => {
      stopQuickConnectPolling();
    };
  }, [stopQuickConnectPolling]);

  // Back to server selection keeps this screen mounted; without this a code
  // approved after leaving would sign the user in later.
  useEffect(() => {
    if (!api?.basePath) {
      stopQuickConnectPolling();
      setQuickConnectCode(null);
      setQuickConnectActive(false);
    }
  }, [api?.basePath, stopQuickConnectPolling]);

  // The protection picker is the global PendingAccountSaveModal: this screen
  // unmounts on login, so it can't host it.
  const [saveAccount, setSaveAccount] = useState(false);

  useEffect(() => {
    if (quickConnectStatus === "expired" || quickConnectStatus === "disabled") {
      setQuickConnectActive(false);
    }
  }, [quickConnectStatus]);

  useEffect(() => {
    if (user) {
      if (quickConnectActive && saveAccount) {
        setPendingAccountSave({ serverName });
      }
      setQuickConnectActive(false);
    }
  }, [user]);

  useEffect(() => {
    (async () => {
      if (_apiUrl) {
        await setServer({
          address: _apiUrl,
        });
      }
    })();
  }, [_apiUrl]);

  // Credentials in the URL sign in once the server is set
  useEffect(() => {
    if (api?.basePath && _apiUrl && _username && _password) {
      setCredentials({ username: _username, password: _password });
      login(_username, _password);
    }
  }, [api?.basePath, _apiUrl, _username, _password]);

  useEffect(() => {
    navigation.setOptions({
      headerTitle: serverName,
      headerLeft: () =>
        api?.basePath ? (
          <HeaderButton
            placement='left'
            variant='text'
            onPress={() => {
              removeServer();
            }}
            style={{ flexDirection: "row", gap: 4 }}
          >
            <HeaderIcon name='back' tintColor={Colors.primary} size={18} />
            <Text className='text-purple-600'>{t("login.change_server")}</Text>
          </HeaderButton>
        ) : null,
    });
  }, [serverName, navigation, api?.basePath]);

  const handleLogin = async () => {
    Keyboard.dismiss();

    if (!credentials.username.trim()) return;

    const ok = await performLogin(credentials.username, credentials.password);
    if (ok && saveAccount) {
      setPendingAccountSave({ serverName });
    }
  };

  const performLogin = async (
    username: string,
    password: string,
  ): Promise<boolean> => {
    setLoading(true);
    try {
      await login(username, password, serverName);
      return true;
    } catch (error) {
      alertLoginFailed(error);
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleAddAccount = (server: SavedServer) => {
    setServer({ address: server.address });
    if (server.name) {
      setServerName(server.name);
    }
  };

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
      } catch (e) {
        if (e instanceof ServerTooOldError) alertServerTooOld();
      } finally {
        setLoadingServerCheck(false);
      }
    },
    [setServer],
  );

  // One start at a time, and only the latest counts.
  const startingRef = useRef(false);
  const startRef = useRef(0);

  // Aborted when the screen goes, so the browser never opens over the next one.
  const leftRef = useRef(new AbortController());
  useEffect(() => {
    const left = new AbortController();
    leftRef.current = left;
    return () => left.abort();
  }, []);

  // Read after awaits, so it needs the latest status.
  const quickConnectStatusRef = useRef(quickConnectStatus);
  quickConnectStatusRef.current = quickConnectStatus;
  const stillWaiting = (start: number) =>
    !leftRef.current.signal.aborted &&
    start === startRef.current &&
    quickConnectStatusRef.current === "waiting";

  // Approve the code on the server's own web page, so whatever it signs in
  // with (password, SSO, passkeys) works without the app knowing about it.
  const approveInBrowser = async (
    code: string,
    start: number,
    reopen = true,
  ) => {
    const left = leftRef.current.signal;
    if (!api?.basePath || left.aborted) return;
    const url = quickConnectPairingUrl(api.basePath, code);
    try {
      if (!(await browserClosedByUser(url, left))) return;
    } catch {
      toast.error(t("custom_links.could_not_open_link"));
      return;
    }
    // Let iOS animate the browser away, then ask the server rather than the
    // last poll: a browser reopened after the approval is one Android can't close.
    await new Promise((resolve) =>
      setTimeout(resolve, QUICK_CONNECT_BROWSER_REOPEN_DELAY_MS),
    );
    const approved = await isQuickConnectApproved();
    if (approved || !stillWaiting(start)) return;
    // SSO plugins land on the home page after signing in, so the code page
    // opens once more on its own; after that the user decides, so it never loops.
    if (reopen && approved === false)
      return approveInBrowser(code, start, false);
    toast.info(t("login.browser_not_finished"), {
      action: {
        label: t("common.continue"),
        onClick: () => {
          if (stillWaiting(start)) void approveInBrowser(code, start, false);
        },
      },
    });
  };

  // "code" shows the code for another device, "browser" approves it here.
  const handleQuickConnect = async (via: "code" | "browser" = "code") => {
    if (startingRef.current) return;
    startingRef.current = true;
    const start = ++startRef.current;
    try {
      const code = await initiateQuickConnect();
      if (start !== startRef.current) {
        stopQuickConnectPolling();
        return;
      }
      if (code) {
        setQuickConnectActive(true);
        if (via === "browser") await approveInBrowser(code, start);
        else setQuickConnectCode(code);
      }
    } catch (error) {
      if (start !== startRef.current) return;
      alertQuickConnectFailed(error, serverName || api?.basePath);
    } finally {
      startingRef.current = false;
    }
  };

  // Polling keeps running, so the code can still be approved from another
  // device; a code still on its way is dropped.
  const closeQuickConnectSheet = () => {
    if (startingRef.current) startRef.current++;
    setQuickConnectCode(null);
  };

  return (
    <SafeAreaView style={{ flex: 1, paddingBottom: 16 }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        {api?.basePath ? (
          <View className='flex flex-col flex-1 justify-center'>
            <View className='px-4 w-full'>
              <View className='flex flex-col space-y-2'>
                <Text className='text-2xl font-bold -mb-2'>
                  {serverName ? (
                    <>
                      {`${t("login.login_to_title")} `}
                      <Text className='text-purple-600'>{serverName}</Text>
                    </>
                  ) : (
                    t("login.login_title")
                  )}
                </Text>
                <Text className='text-xs text-neutral-400'>{api.basePath}</Text>
                <Input
                  placeholder={t("login.username_placeholder")}
                  onChangeText={(text) =>
                    setCredentials((prev) => ({ ...prev, username: text }))
                  }
                  onEndEditing={(e) => {
                    const newValue = e.nativeEvent.text;
                    if (newValue && newValue !== credentials.username) {
                      setCredentials((prev) => ({
                        ...prev,
                        username: newValue,
                      }));
                    }
                  }}
                  value={credentials.username}
                  keyboardType='default'
                  returnKeyType='done'
                  autoCapitalize='none'
                  autoCorrect={false}
                  textContentType='username'
                  clearButtonMode='while-editing'
                  maxLength={500}
                />

                <Input
                  placeholder={t("login.password_placeholder")}
                  onChangeText={(text) =>
                    setCredentials((prev) => ({ ...prev, password: text }))
                  }
                  onEndEditing={(e) => {
                    const newValue = e.nativeEvent.text;
                    if (newValue && newValue !== credentials.password) {
                      setCredentials((prev) => ({
                        ...prev,
                        password: newValue,
                      }));
                    }
                  }}
                  value={credentials.password}
                  secureTextEntry
                  keyboardType='default'
                  returnKeyType='done'
                  autoCapitalize='none'
                  textContentType='password'
                  clearButtonMode='while-editing'
                  maxLength={500}
                />
                <TouchableOpacity
                  onPress={() => setSaveAccount(!saveAccount)}
                  className='flex flex-row items-center py-2'
                  activeOpacity={0.7}
                >
                  <Switch
                    value={saveAccount}
                    onValueChange={setSaveAccount}
                    trackColor={{ false: "#3f3f46", true: Colors.primary }}
                    thumbColor='white'
                  />
                  <Text className='ml-3 text-neutral-300'>
                    {t("save_account.save_for_later")}
                  </Text>
                </TouchableOpacity>
                <View className='flex flex-row items-center justify-between'>
                  <Button
                    onPress={handleLogin}
                    loading={loading}
                    disabled={!credentials.username.trim()}
                    className='flex-1 mr-2'
                  >
                    {t("login.login_button")}
                  </Button>
                  <TouchableOpacity
                    onPress={() => handleQuickConnect("code")}
                    className='p-2 bg-neutral-900 rounded-xl h-12 w-12 flex items-center justify-center'
                  >
                    <MaterialCommunityIcons
                      name='cellphone-lock'
                      size={24}
                      color='white'
                    />
                  </TouchableOpacity>
                </View>
                {WebBrowser && (
                  <TouchableOpacity
                    onPress={() => handleQuickConnect("browser")}
                    className='flex flex-row items-center justify-center py-3 mr-14'
                    activeOpacity={0.7}
                  >
                    <MaterialCommunityIcons
                      name='web'
                      size={18}
                      color={Colors.primary}
                    />
                    <Text className='ml-2 text-purple-600'>
                      {t("login.login_with_browser")}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            <View className='absolute bottom-0 left-0 w-full px-4 mb-2' />
          </View>
        ) : (
          <View className='flex flex-col flex-1 items-center justify-center w-full'>
            <View className='flex flex-col gap-y-2 px-4 w-full -mt-36'>
              <Image
                // The mark fills 88% of its square, so the small margins line
                // its left edge up with the title below.
                style={{
                  width: 72,
                  height: 72,
                  marginLeft: -5,
                  marginBottom: -4,
                }}
                source={require("@/assets/images/adafin-mark.svg")}
              />
              <Text className='text-3xl font-bold'>Adafin</Text>
              <Text className='text-neutral-500'>
                {t("server.enter_url_to_jellyfin_server")}
              </Text>
              <Input
                testID='login-server-url'
                aria-label={t("server.server_url")}
                placeholder={t("server.server_url_placeholder")}
                onChangeText={setServerURL}
                value={serverURL}
                keyboardType='url'
                returnKeyType='done'
                autoCapitalize='none'
                textContentType='URL'
                maxLength={500}
              />
              <Button
                testID='login-connect'
                loading={loadingServerCheck}
                disabled={loadingServerCheck}
                onPress={async () => {
                  await handleConnect(serverURL, connectHeaders);
                }}
                className='w-full grow'
              >
                {t("server.connect_button")}
              </Button>

              <TouchableOpacity
                onPress={openHeaderSheet}
                className='flex flex-row items-center justify-between py-3'
                activeOpacity={0.7}
              >
                <Text className='text-purple-600'>
                  {t("custom_headers.advanced_title")}
                </Text>
                <View className='flex flex-row items-center'>
                  <Text className='text-xs text-neutral-400 mr-1'>
                    {usableHeaders.length > 0
                      ? t("custom_headers.header_count", {
                          count: usableHeaders.length,
                        })
                      : t("custom_headers.source_none")}
                  </Text>
                  <Ionicons
                    name='chevron-forward'
                    size={18}
                    color={Colors.primary}
                  />
                </View>
              </TouchableOpacity>

              {/* A listed server connects with its own saved headers. */}
              <JellyfinServerDiscovery
                onServerSelect={async (server) => {
                  setServerURL(server.address);
                  if (server.serverName) {
                    setServerName(server.serverName);
                  }
                  await handleConnect(server.address);
                }}
              />
              <PreviousServersList
                onServerSelect={async (s) => {
                  await handleConnect(s.address);
                }}
                onQuickLogin={loginWithSavedCredential}
                onPasswordLogin={loginWithPassword}
                onAddAccount={handleAddAccount}
              />
            </View>
          </View>
        )}
      </KeyboardAvoidingView>

      <QuickConnectCodeModal
        code={quickConnectCode}
        status={quickConnectStatus}
        serverName={serverName || api?.basePath || ""}
        onNewCode={() => handleQuickConnect("code")}
        onClose={closeQuickConnectSheet}
      />
    </SafeAreaView>
  );
};
