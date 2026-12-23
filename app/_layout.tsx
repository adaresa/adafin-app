// Must stay above every other import: it runs the storage migrations.
import "@/utils/bootstrap";
import "@/augmentations";
import "@/features/manhwa/progress/backgroundTask";
import { ActionSheetProvider } from "@expo/react-native-action-sheet";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import NetInfo from "@react-native-community/netinfo";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import {
  MutationCache,
  onlineManager,
  QueryCache,
  QueryClient,
} from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import * as BackgroundTask from "expo-background-task";
import { Image } from "expo-image";
import { Platform } from "react-native";
import { GlobalModal } from "@/components/GlobalModal";
import { ActionSheetHost } from "@/components/menu/ActionSheetHost";
import { OfflineProgressSync } from "@/components/OfflineProgressSync";
import { PendingAccountSaveModal } from "@/components/PendingAccountSaveModal";
import {
  IMAGE_DISK_CACHE_BYTES,
  TV_IMAGE_DISK_CACHE_BYTES,
} from "@/constants/Images";
import { TIDE_NAVIGATION_THEME } from "@/design/navigationTheme";
import { DownloadsHubHost } from "@/features/downloads/DownloadsHubHost";
import { OrientationCover } from "@/features/player/OrientationCover";
import { SeerrAutoLogin } from "@/features/seerr/SeerrAutoLogin";
import { SyncPlayPlaybackBridge } from "@/features/syncplay/SyncPlayPlaybackBridge";
import { useUpdateChecks } from "@/features/updates/useUpdateChecks";
import { enableTVMenuKeyInterception } from "@/hooks/useTVBackHandler";
import i18n from "@/i18n";
import { DownloadProvider } from "@/providers/DownloadProvider";
import { GlobalModalProvider } from "@/providers/GlobalModalProvider";
import { InactivityProvider } from "@/providers/InactivityProvider";
import { IntroSheetProvider } from "@/providers/IntroSheetProvider";
import { apiAtom, JellyfinProvider } from "@/providers/JellyfinProvider";
import { MusicPlayerProvider } from "@/providers/MusicPlayerProvider";
import { NativePlayerProvider } from "@/providers/NativePlayerProvider";
import { NetworkStatusProvider } from "@/providers/NetworkStatusProvider";
import { ServerUrlProvider } from "@/providers/ServerUrlProvider";
import { SyncPlayProvider } from "@/providers/SyncPlayProvider";
import { WebSocketProvider } from "@/providers/WebSocketProvider";
import { WifiSsidProvider } from "@/providers/WifiSsidProvider";
import { useSettings } from "@/utils/atoms/settings";
import {
  BACKGROUND_FETCH_TASK,
  BACKGROUND_FETCH_TASK_SESSIONS,
} from "@/utils/background-tasks";
import { shippedLanguage } from "@/utils/languages";
import { LogProvider } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import { responseRoute } from "@/utils/notificationRoute";
import {
  queryDehydrateOptions,
  withoutPersistedMutations,
  withoutRedundantSaves,
} from "@/utils/queryPersistence";
import { shouldRetryQuery } from "@/utils/queryRetry";
import { reportDataError } from "@/utils/reportDataError";

const Notifications = !Platform.isTV ? require("expo-notifications") : null;
const JellyfinCastStopReporter = Platform.isTV
  ? null
  : require("@/components/JellyfinCastStopReporter").JellyfinCastStopReporter;

import { getSessionApi } from "@jellyfin/sdk/lib/utils/api/session-api";
import { getLocales } from "expo-localization";
import { Stack, ThemeProvider, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import * as TaskManager from "expo-task-manager";
import { Provider as JotaiProvider, useAtomValue } from "jotai";
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { Appearance, LogBox } from "react-native";
import { SystemBars } from "react-native-edge-to-edge";
import { GestureHandlerRootView } from "react-native-gesture-handler";

if (Platform.isTV) {
  LogBox.ignoreLogs(["HoverGestureHandler is not supported on tvOS"]);
}

import { useAppLanguage } from "@/hooks/useAppLanguage";
import useRouter from "@/hooks/useAppRouter";
import { useNativePlayerLogBridge } from "@/hooks/useNativePlayerLogBridge";
import { useNotificationActions } from "@/hooks/useNotificationActions";
import { useNotificationRegistration } from "@/hooks/useNotificationRegistration";
import { useNotificationSettingsLink } from "@/hooks/useNotificationSettingsLink";
import { useAppOrientation } from "@/hooks/useOrientation";
import { usePushRegistration } from "@/hooks/usePushRegistration";
import { settingsAtom } from "@/utils/atoms/settings";
import { store as jotaiStore, store } from "@/utils/store";
import "react-native-reanimated";
import {
  configureReanimatedLogger,
  ReanimatedLogLevel,
} from "react-native-reanimated";
import { Toaster } from "sonner-native";

// Back from a deep link lands on the tabs: Expo Router reads the anchor, not initialRouteName.
export const unstable_settings = { anchor: "(auth)/(tabs)" };

configureReanimatedLogger({
  level: ReanimatedLogLevel.warn,
  strict: false,
});

if (!Platform.isTV) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

SplashScreen.preventAutoHideAsync();

SplashScreen.setOptions({
  duration: 500,
  fade: true,
});

// expo-image's memory cache is unbounded by default and pins decoded bitmaps.
// Tighter on TV, which shares RAM with the player. Cost is bytes of bitmap.
try {
  Image.configureCache({
    maxMemoryCost: Platform.isTV
      ? 8 * 1024 * 1024 // ~8 MB on TV
      : 128 * 1024 * 1024, // ~128 MB on mobile
    maxDiskSize: Platform.isTV
      ? TV_IMAGE_DISK_CACHE_BYTES
      : IMAGE_DISK_CACHE_BYTES,
  });
} catch {
  // configureCache is a no-op on some platforms/versions; safe to ignore.
}

/** Opens what a notification is about, the tapped one and the one that launched the app. */
function useNotificationObserver() {
  const router = useRouter();

  useEffect(() => {
    if (Platform.isTV) return;

    let isMounted = true;

    // The launch notification: the listener below is registered too late to see it.
    Notifications.getLastNotificationResponseAsync().then(
      (response: { notification: any; actionIdentifier: string } | null) => {
        if (!isMounted) return;
        // A button is carried out by useNotificationActions, and opens nothing.
        const route = responseRoute(
          response,
          Notifications.DEFAULT_ACTION_IDENTIFIER,
        );
        if (route) {
          router.push(route as never);
        }
      },
    );

    return () => {
      isMounted = false;
    };
  }, [router]);
}

if (!Platform.isTV) {
  TaskManager.defineTask(BACKGROUND_FETCH_TASK_SESSIONS, async () => {
    console.log("TaskManager ~ sessions trigger");

    const api = store.get(apiAtom);
    if (api === null || api === undefined) return;

    const response = await getSessionApi(api).getSessions({
      activeWithinSeconds: 360,
    });

    const result = response.data.filter((s) => s.NowPlayingItem);
    Notifications.setBadgeCountAsync(result.length);

    return BackgroundTask.BackgroundTaskResult.Success;
  });

  TaskManager.defineTask(BACKGROUND_FETCH_TASK, async () => {
    console.log("TaskManager ~ trigger");
    return BackgroundTask.BackgroundTaskResult.Success;
  });
}

function RootLayout() {
  Appearance.setColorScheme("dark");

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <JotaiProvider store={jotaiStore}>
        <ActionSheetProvider>
          <I18nextProvider i18n={i18n}>
            <Layout />
          </I18nextProvider>
        </ActionSheetProvider>
      </JotaiProvider>
    </GestureHandlerRootView>
  );
}

export default RootLayout;

// Render-phase crashes get a retry screen instead of a blank app.
export { RouteErrorBoundary as ErrorBoundary } from "@/components/RouteErrorBoundary";

onlineManager.setEventListener((setOnline) => {
  return NetInfo.addEventListener((state) => {
    setOnline(!!state.isConnected);
  });
});

// Every query failure goes through reportDataError (utils/reportDataError.ts).
const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => reportDataError("query", query.queryKey, error),
  }),
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) =>
      reportDataError("mutation", mutation.options.mutationKey, error),
  }),
  defaultOptions: {
    queries: {
      staleTime: 0, // Always stale - triggers background refetch on mount
      gcTime: 1000 * 60 * 60 * 24, // 24 hours - keep in cache for offline
      networkMode: "offlineFirst", // Return cache first, refetch if online
      refetchOnMount: true, // Refetch when component mounts
      refetchOnReconnect: true, // Refetch when network reconnects
      refetchOnWindowFocus: false, // Not needed for mobile
      retry: shouldRetryQuery, // Never offline, nor for a stale id
    },
    mutations: {
      networkMode: "online", // Only run mutations when online
    },
  },
});

// What the persister writes and restores is in utils/queryPersistence.ts.
const mmkvPersister = withoutPersistedMutations(
  withoutRedundantSaves(
    createSyncStoragePersister({
      storage: {
        getItem: (key) => storage.getString(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: (key) => storage.remove(key),
      },
    }),
  ),
);

function Layout() {
  const { settings } = useSettings();
  const settingsLoaded = useAtomValue(settingsAtom) !== null;
  const _segments = useSegments();

  useEffect(() => {
    enableTVMenuKeyInterception();
  }, []);

  // The app's language, also used for this device's plugin notifications.
  const language = shippedLanguage(
    settings?.preferedLanguage ?? getLocales()[0].languageCode ?? "en",
  );

  useAppLanguage(language, settingsLoaded, queryClient, Notifications);

  useAppOrientation();
  useNotificationObserver();
  useNotificationActions(queryClient);
  useNotificationSettingsLink();
  useNativePlayerLogBridge();
  useUpdateChecks();

  const expoPushToken = useNotificationRegistration();

  usePushRegistration(expoPushToken?.data, language);

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: mmkvPersister,
        maxAge: 1000 * 60 * 60 * 24, // 24 hours max cache age
        dehydrateOptions: queryDehydrateOptions,
      }}
    >
      <JellyfinProvider>
        <InactivityProvider>
          <WifiSsidProvider>
            <ServerUrlProvider>
              <NetworkStatusProvider>
                <LogProvider>
                  <WebSocketProvider>
                    <SyncPlayProvider>
                      <DownloadProvider>
                        <DownloadsHubHost />
                        <NativePlayerProvider>
                          <SyncPlayPlaybackBridge />
                          <MusicPlayerProvider>
                            <GlobalModalProvider>
                              <BottomSheetModalProvider>
                                <IntroSheetProvider>
                                  <ThemeProvider value={TIDE_NAVIGATION_THEME}>
                                    <SystemBars style='light' hidden={false} />
                                    {JellyfinCastStopReporter && (
                                      <JellyfinCastStopReporter />
                                    )}
                                    <Stack>
                                      <Stack.Screen
                                        name='(auth)/(tabs)'
                                        options={{
                                          headerShown: false,
                                          title: "",
                                          header: () => null,
                                        }}
                                      />
                                      <Stack.Screen
                                        name='(auth)/player'
                                        options={{
                                          headerShown: false,
                                          title: "",
                                          header: () => null,
                                        }}
                                      />
                                      <Stack.Screen
                                        name='(auth)/manhwa-reader'
                                        options={{
                                          headerShown: false,
                                          title: "",
                                          header: () => null,
                                        }}
                                      />
                                      <Stack.Screen
                                        name='(auth)/(account)'
                                        options={{
                                          headerShown: false,
                                          presentation: "modal",
                                        }}
                                      />
                                      <Stack.Screen
                                        name='(auth)/now-playing'
                                        options={{
                                          headerShown: false,
                                          presentation: "modal",
                                          gestureEnabled: true,
                                        }}
                                      />
                                      <Stack.Screen
                                        name='login'
                                        options={{
                                          // The phone's page draws its own back button.
                                          headerShown: Platform.isTV,
                                          title: "",
                                          headerTransparent:
                                            Platform.OS === "ios",
                                        }}
                                      />
                                      <Stack.Screen name='+not-found' />
                                      <Stack.Screen
                                        name='(auth)/tv-syncplay-modal'
                                        options={{
                                          headerShown: false,
                                          presentation: "transparentModal",
                                          animation: "fade",
                                        }}
                                      />
                                      <Stack.Screen
                                        name='(auth)/tv-option-modal'
                                        options={{
                                          headerShown: false,
                                          presentation: "transparentModal",
                                          animation: "fade",
                                        }}
                                      />
                                      <Stack.Screen
                                        name='(auth)/tv-episodes-modal'
                                        options={{
                                          headerShown: false,
                                          presentation: "transparentModal",
                                          animation: "fade",
                                        }}
                                      />
                                      <Stack.Screen
                                        name='(auth)/tv-library-sheet-modal'
                                        options={{
                                          headerShown: false,
                                          presentation: "transparentModal",
                                          animation: "fade",
                                        }}
                                      />
                                      <Stack.Screen
                                        name='(auth)/tv-subtitle-modal'
                                        options={{
                                          headerShown: false,
                                          presentation: "transparentModal",
                                          animation: "fade",
                                        }}
                                      />
                                      <Stack.Screen
                                        name='(auth)/tv-request-modal'
                                        options={{
                                          headerShown: false,
                                          presentation: "transparentModal",
                                          animation: "fade",
                                        }}
                                      />
                                      <Stack.Screen
                                        name='(auth)/tv-season-select-modal'
                                        options={{
                                          headerShown: false,
                                          presentation: "transparentModal",
                                          animation: "fade",
                                        }}
                                      />
                                      <Stack.Screen
                                        name='(auth)/tv-issue-modal'
                                        options={{
                                          headerShown: false,
                                          presentation: "transparentModal",
                                          animation: "fade",
                                        }}
                                      />
                                      <Stack.Screen
                                        name='(auth)/tv-series-season-modal'
                                        options={{
                                          headerShown: false,
                                          presentation: "transparentModal",
                                          animation: "fade",
                                        }}
                                      />
                                      <Stack.Screen
                                        name='(auth)/tv-user-switch-modal'
                                        options={{
                                          headerShown: false,
                                          presentation: "transparentModal",
                                          animation: "fade",
                                        }}
                                      />
                                    </Stack>
                                    {!Platform.isTV && <OrientationCover />}
                                    <Toaster
                                      duration={4000}
                                      toastOptions={{
                                        style: {
                                          backgroundColor: "#262626",
                                          borderColor: "#363639",
                                          borderWidth: 1,
                                        },
                                        titleStyle: {
                                          color: "white",
                                        },
                                      }}
                                      closeButton
                                    />
                                    {!Platform.isTV && <GlobalModal />}
                                    {!Platform.isTV && <ActionSheetHost />}
                                    {!Platform.isTV && (
                                      <PendingAccountSaveModal />
                                    )}
                                    <SeerrAutoLogin />
                                    <OfflineProgressSync />
                                  </ThemeProvider>
                                </IntroSheetProvider>
                              </BottomSheetModalProvider>
                            </GlobalModalProvider>
                          </MusicPlayerProvider>
                        </NativePlayerProvider>
                      </DownloadProvider>
                    </SyncPlayProvider>
                  </WebSocketProvider>
                </LogProvider>
              </NetworkStatusProvider>
            </ServerUrlProvider>
          </WifiSsidProvider>
        </InactivityProvider>
      </JellyfinProvider>
    </PersistQueryClientProvider>
  );
}
