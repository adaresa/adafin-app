import { useLocalSearchParams } from "expo-router";
import { t } from "i18next";
import { useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  BackHandler,
  Keyboard,
  type NativeEventSubscription,
  Platform,
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
} from "react-native";
import { useMMKVString } from "react-native-mmkv";
import { toast } from "sonner-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import JellyfinServerDiscovery from "@/components/JellyfinServerDiscovery";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { PreviousServersList } from "@/components/PreviousServersList";
import { QUICK_CONNECT_BROWSER_REOPEN_DELAY_MS } from "@/constants/QuickConnect";
import { Button } from "@/design/components/Button";
import { TextField } from "@/design/components/TextField";
import { TideText } from "@/design/components/TideText";
import { sizes } from "@/design/space";
import { CustomHeaderSheet } from "@/features/settings/CustomHeaderSheet";
import { alertQuickConnectFailed } from "@/features/sign-in/loginAlerts";
import { MoreWays } from "@/features/sign-in/MoreWays";
import { QuickConnectCodeModal } from "@/features/sign-in/QuickConnectCodeModal";
import { SavedProfiles, savedProfiles } from "@/features/sign-in/SavedProfiles";
import { SignInPage } from "@/features/sign-in/SignInPage";
import { useQuickConnectOffered } from "@/features/sign-in/useQuickConnectOffered";
import { useSavedAccountPrompts } from "@/features/sign-in/useSavedAccountPrompts";
import { useHaptic } from "@/hooks/useHaptic";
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
  HttpNotTriedError,
  ServerTooOldError,
} from "@/utils/jellyfin/checkServer";
import { OWN_SERVER } from "@/utils/jellyfin/ownServer";
import { quickConnectPairingUrl } from "@/utils/quickConnectPairing";
import {
  getPreviousServers,
  type SavedServer,
} from "@/utils/secureCredentials";
import { serverLine } from "@/utils/serverUrl/serverLine";
import { unreachableMessage } from "./session/signInErrors";

// TV has no browser; its login shows a QR code for the same page instead. In a
// browser there is no other one to open.
const WebBrowser =
  Platform.isTV || Platform.OS === "web" ? null : require("expo-web-browser");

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

  // Under the field they are about, until the next try or keystroke.
  const [serverError, setServerError] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const errorHaptic = useHaptic("error");
  const passwordRef = useRef<TextInputInstance>(null);

  // Read again whenever the stored list changes.
  const [storedServers, setStoredServers] = useMMKVString("previousServers");
  const profiles = useMemo(
    () => savedProfiles(getPreviousServers()),
    [storedServers],
  );
  // The people saved on this phone come first; the address is one tap away.
  const [addressAsked, setAddressAsked] = useState(false);
  const showProfiles = !addressAsked && profiles.length > 0;
  const canReturnToProfiles = addressAsked && profiles.length > 0;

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

  const quickConnectOffered = useQuickConnectOffered(api);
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
  // A password login whose account is still to be saved.
  const savingLoginRef = useRef(false);

  useEffect(() => {
    if (quickConnectStatus === "expired" || quickConnectStatus === "disabled") {
      setQuickConnectActive(false);
    }
  }, [quickConnectStatus]);

  useEffect(() => {
    if (user) {
      // As the user signs in: `login` settles only after more requests, and by
      // then Home has opened its welcome sheet under this one.
      if (savingLoginRef.current || (quickConnectActive && saveAccount)) {
        savingLoginRef.current = false;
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

  const onLoginForm = Boolean(api?.basePath);

  // The provider rebuilds `removeServer` on every render. Listening again then
  // would put this handler over an open sheet's, and back would leave the page.
  const removeServerRef = useRef(removeServer);
  removeServerRef.current = removeServer;

  // Android's back goes to the step before, as the button on the page does.
  useEffect(() => {
    if (Platform.OS !== "android" || !(onLoginForm || canReturnToProfiles)) {
      return;
    }
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (onLoginForm) removeServerRef.current();
        else setAddressAsked(false);
        return true;
      },
    );
    return () => subscription.remove();
  }, [onLoginForm, canReturnToProfiles]);

  const handleLogin = async () => {
    Keyboard.dismiss();

    if (!credentials.username.trim()) return;

    savingLoginRef.current = saveAccount;
    const ok = await performLogin(credentials.username, credentials.password);
    const stillToSave = savingLoginRef.current;
    savingLoginRef.current = false;
    if (ok && stillToSave) {
      setPendingAccountSave({ serverName });
    }
  };

  const performLogin = async (
    username: string,
    password: string,
  ): Promise<boolean> => {
    setLoading(true);
    setLoginError(null);
    try {
      await login(username, password, serverName);
      return true;
    } catch (error) {
      // The server was reached and named by now, so this is never "can't connect".
      setLoginError(
        error instanceof Error
          ? error.message
          : t("login.an_unexpected_error_occurred"),
      );
      errorHaptic();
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
      const fail = (message: string) => {
        setServerError(message);
        setAddressAsked(true);
        errorHaptic();
      };
      setServerError(null);
      setLoadingServerCheck(true);
      try {
        const result = await checkJellyfinServer(
          url.trim().replace(/\/$/, ""),
          headers,
        );
        if (!result) {
          fail(unreachableMessage(t));
          return;
        }
        setServerName(result.name);
        await setServer({ address: result.url, name: result.name });
      } catch (e) {
        fail(
          e instanceof ServerTooOldError
            ? t("login.server_too_old")
            : e instanceof HttpNotTriedError
              ? t("login.https_answered_http_not_tried")
              : unreachableMessage(t),
        );
      } finally {
        setLoadingServerCheck(false);
      }
    },
    [setServer, errorHaptic],
  );

  // The page's own server needs no address: straight to the name and password.
  useEffect(() => {
    if (OWN_SERVER && !_apiUrl) void handleConnect(OWN_SERVER);
  }, []);

  // A listed server answers in the address field, where its error shows too.
  const connectToSaved = (server: SavedServer) => {
    setServerURL(server.address);
    return handleConnect(server.address);
  };

  const {
    signIn: signInToSaved,
    busy: signingInTo,
    prompts: savedAccountPrompts,
  } = useSavedAccountPrompts({
    onQuickLogin: loginWithSavedCredential,
    onPasswordLogin: loginWithPassword,
    onServerSelect: connectToSaved,
    onForgotten: () => setStoredServers(JSON.stringify(getPreviousServers())),
  });

  const addProfile = () => {
    const servers = getPreviousServers();
    if (servers.length === 1) handleAddAccount(servers[0]);
    else setAddressAsked(true);
  };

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

  const connect = () => {
    if (!serverURL.trim() || loadingServerCheck) return;
    Keyboard.dismiss();
    return handleConnect(serverURL, connectHeaders);
  };

  if (!onLoginForm && OWN_SERVER) {
    return (
      <SignInPage title='Adafin' subtitle={serverError ?? undefined}>
        {serverError ? (
          <Button
            label={t("player.try_again")}
            loading={loadingServerCheck}
            onPress={() => handleConnect(OWN_SERVER as string)}
          />
        ) : null}
      </SignInPage>
    );
  }

  if (!onLoginForm && showProfiles) {
    return (
      <SignInPage title={t("login.whos_watching")} centered>
        <SavedProfiles
          profiles={profiles}
          busy={signingInTo}
          onPick={({ server, account }) => signInToSaved(server, account)}
          onAdd={addProfile}
        />
        <Button
          label={t("login.use_another_server")}
          variant='secondary'
          onPress={() => setAddressAsked(true)}
          style={styles.otherServer}
        />
        {savedAccountPrompts}
      </SignInPage>
    );
  }

  if (!onLoginForm) {
    return (
      <SignInPage
        title='Adafin'
        subtitle={t("server.enter_url_to_jellyfin_server")}
        onBack={canReturnToProfiles ? () => setAddressAsked(false) : undefined}
        backLabel={t("common.back")}
      >
        <TextField
          testID='login-server-url'
          label={t("server.server_url")}
          example={t("server.server_url_placeholder")}
          error={serverError}
          onChangeText={(text) => {
            setServerURL(text);
            setServerError(null);
          }}
          value={serverURL}
          keyboardType='url'
          returnKeyType='go'
          onSubmitEditing={connect}
          textContentType='URL'
          maxLength={500}
        />
        <Button
          testID='login-connect'
          label={t("server.connect_button")}
          loading={loadingServerCheck}
          disabled={!serverURL.trim()}
          onPress={connect}
          style={styles.action}
        />
        <PreviousServersList
          onServerSelect={connectToSaved}
          onQuickLogin={loginWithSavedCredential}
          onPasswordLogin={loginWithPassword}
          onAddAccount={handleAddAccount}
        />
        <View style={styles.more}>
          <MoreWays label={t("server.more_ways")}>
            {/* A listed server connects with its own saved headers. */}
            <JellyfinServerDiscovery
              onServerSelect={async (server) => {
                setServerURL(server.address);
                if (server.serverName) setServerName(server.serverName);
                await handleConnect(server.address);
              }}
            >
              <ListItem
                onPress={openHeaderSheet}
                title={t("custom_headers.title")}
                value={
                  usableHeaders.length > 0
                    ? t("custom_headers.header_count", {
                        count: usableHeaders.length,
                      })
                    : undefined
                }
                showArrow
              />
            </JellyfinServerDiscovery>
          </MoreWays>
        </View>
      </SignInPage>
    );
  }

  const codeRow = (
    <ListItem
      onPress={() => handleQuickConnect("code")}
      title={t("login.login_with_code")}
      subtitle={t("login.login_with_code_hint")}
      showArrow
    />
  );

  return (
    <SignInPage
      title={t("login.login_title")}
      subtitle={serverLine(api?.basePath, serverName)}
      onBack={OWN_SERVER ? undefined : () => removeServer()}
      backLabel={t("login.change_server")}
    >
      <View style={styles.fields}>
        <TextField
          label={t("login.username_placeholder")}
          onChangeText={(username) => {
            setCredentials((prev) => ({ ...prev, username }));
            setLoginError(null);
          }}
          // A password manager can fill the field without a change event.
          onEndEditing={(e) => {
            const username = e.nativeEvent.text;
            if (username) setCredentials((prev) => ({ ...prev, username }));
          }}
          value={credentials.username}
          returnKeyType='next'
          submitBehavior='submit'
          onSubmitEditing={() => passwordRef.current?.focus()}
          textContentType='username'
          autoComplete='username'
          maxLength={500}
        />
        <TextField
          inputRef={passwordRef}
          label={t("login.password_placeholder")}
          password
          error={loginError}
          marksError={loginError !== unreachableMessage(t)}
          onChangeText={(password) => {
            setCredentials((prev) => ({ ...prev, password }));
            setLoginError(null);
          }}
          onEndEditing={(e) => {
            const password = e.nativeEvent.text;
            if (password) setCredentials((prev) => ({ ...prev, password }));
          }}
          value={credentials.password}
          returnKeyType='go'
          onSubmitEditing={handleLogin}
          textContentType='password'
          autoComplete='current-password'
          maxLength={500}
        />
      </View>
      {/* A browser has nowhere safe to keep an account, and stays signed in anyway. */}
      {OWN_SERVER ? null : (
        <Pressable
          onPress={() => setSaveAccount(!saveAccount)}
          style={styles.save}
          accessibilityRole='switch'
          accessibilityState={{ checked: saveAccount }}
          accessibilityLabel={t("save_account.save_for_later")}
          accessibilityHint={t("save_account.save_for_later_hint")}
        >
          <View style={styles.saveLabel}>
            <TideText variant='rowTitle' color='textBody'>
              {t("save_account.save_for_later")}
            </TideText>
            <TideText variant='caption' color='text2'>
              {t("save_account.save_for_later_hint")}
            </TideText>
          </View>
          <SettingSwitch value={saveAccount} onValueChange={setSaveAccount} />
        </Pressable>
      )}
      <Button
        testID='login-submit'
        label={t("login.login_button")}
        onPress={handleLogin}
        loading={loading}
        disabled={!credentials.username.trim()}
        style={styles.action}
      />
      {quickConnectOffered ? (
        <View style={WebBrowser ? styles.more : styles.onlyWay}>
          {WebBrowser ? (
            <MoreWays label={t("login.more_ways")}>
              <ListGroup>
                <ListItem
                  onPress={() => handleQuickConnect("browser")}
                  title={t("login.login_with_browser")}
                  subtitle={t("login.login_with_browser_hint")}
                  showArrow
                />
                {codeRow}
              </ListGroup>
            </MoreWays>
          ) : (
            <ListGroup>{codeRow}</ListGroup>
          )}
        </View>
      ) : null}

      <QuickConnectCodeModal
        code={quickConnectCode}
        status={quickConnectStatus}
        serverName={serverName || api?.basePath || ""}
        onNewCode={() => handleQuickConnect("code")}
        onClose={closeQuickConnectSheet}
      />
    </SignInPage>
  );
};

const styles = StyleSheet.create({
  fields: { gap: 14 },
  action: { marginTop: 20 },
  more: { marginTop: 12 },
  onlyWay: { marginTop: 28 },
  otherServer: { alignSelf: "center", marginTop: 36 },
  save: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: sizes.minTarget + 4,
    marginTop: 10,
    paddingHorizontal: 4,
  },
  saveLabel: { flex: 1 },
});
