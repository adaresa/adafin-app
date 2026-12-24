import { Redirect, Stack, useSegments } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useAtomValue } from "jotai";
import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";
import { SystemBars } from "react-native-edge-to-edge";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import type { TVNavBarTab } from "@/components/tv/TVNavBar";
import { TVNavBar } from "@/components/tv/TVNavBar";
import { AndroidTabScene } from "@/features/shell/AndroidTabScene";
import type { FloatingTab } from "@/features/shell/FloatingTabBar";
import { useOfflineStart } from "@/features/shell/offlineStart";
import { TabBarTopProvider } from "@/features/shell/TabBarTop";
import { tabBarStyle } from "@/features/shell/tabBar";
import { useAdaFinSession } from "@/hooks/useAdaFinSession";
import useRouter from "@/hooks/useAppRouter";
import {
  isAtTabRoot,
  isTabRoute,
  useTVHomeBackHandler,
  useTVTabRootBackHandler,
} from "@/hooks/useTVBackHandler";
import { useSettings } from "@/utils/atoms/settings";
import { tvHomeScrolledAtom } from "@/utils/atoms/tvNavBar";
import { eventBus } from "@/utils/eventBus";
import {
  isTVTabGone,
  showsWatchlists,
  type TVTabGroup,
  tvTabGroups,
} from "@/utils/tvTabs";

const MiniPlayerBar = Platform.isTV
  ? () => null
  : require("@/features/music/MiniPlayerBar").MiniPlayerBar;
const MiniBarScrim = Platform.isTV
  ? () => null
  : require("@/features/shell/MiniBarScrim").MiniBarScrim;
const RemoteBar = Platform.isTV
  ? () => null
  : require("@/features/remote/RemoteBar").RemoteBar;
const LeftVideoBar = Platform.isTV
  ? () => null
  : require("@/features/remote/LeftVideoBar").LeftVideoBar;
const RemoteWatcher = Platform.isTV
  ? () => null
  : require("@/features/remote/RemoteWatcher").RemoteWatcher;
const MusicPlaybackEngine = Platform.isTV
  ? () => null
  : require("@/features/music/MusicPlaybackEngine").MusicPlaybackEngine;

// Catches a crash here or in a nested layout; retry remounts the navigator, tab bar included.
export { RouteErrorBoundary as ErrorBoundary };

export const unstable_settings = {
  // Expo Router reads the initial route from the anchor, not initialRouteName.
  anchor: "(home)",
  // A crashing screen shows the fallback in its own place; the tab bar stays.
  screenErrorBoundary: RouteErrorBoundary,
};

const IS_ANDROID_TV = Platform.isTV && Platform.OS === "android";
// Android phones draw iOS's floating bar themselves (`AndroidTabScene`) over
// the native tabs, whose own bar is hidden and whose content runs under it.
const FLOATING_BAR = Platform.OS === "android" && !Platform.isTV;

// One element: the layout draws again on every navigation, its pages needn't.
const TV_STACK = (
  <Stack screenOptions={{ headerShown: false, animation: "none" }} />
);

function TVTabLayout() {
  const { t } = useTranslation();
  const segments = useSegments();
  const router = useRouter();

  const currentTab = segments.find(isTabRoute);
  const atTabRoot = isAtTabRoot(segments);
  // A panel or the player lies over the tabs and names none of them: the bar
  // stays as the page under it left it.
  const covered = !currentTab;
  const under = useRef({ tab: "(home)" as string, atRoot: true });
  if (currentTab) under.current = { tab: currentTab, atRoot: atTabRoot };
  const { settings } = useSettings();
  const watchlists = showsWatchlists(settings);

  const tabs: TVNavBarTab[] = useMemo(() => {
    const labels: Record<TVTabGroup, string> = {
      "(home)": t("tabs.home"),
      "(search)": t("tabs.search"),
      "(tv-favorites)": t("tabs.favorites"),
      "(tv-watchlists)": t("watchlists.title"),
      "(libraries)": t("tabs.library"),
      "(tv-settings)": t("tabs.settings"),
    };
    return tvTabGroups(watchlists).map((key) => ({ key, label: labels[key] }));
  }, [t, watchlists]);

  const activeTabKey = under.current.tab;
  const homeScrolled = useAtomValue(tvHomeScrolledAtom);

  const handleTabChange = useCallback(
    (key: string) => {
      if (key === currentTab) return;

      if (key === "(home)") eventBus.emit("scrollToTop");
      if (key === "(search)") eventBus.emit("searchTabPressed");

      router.replace(`/(auth)/(tabs)/${key}`);
    },
    [currentTab, router],
  );

  const navigateHome = useCallback(() => {
    router.replace("/(auth)/(tabs)/(home)");
  }, [router]);
  useTVTabRootBackHandler(navigateHome, atTabRoot, currentTab);

  // A settings refresh can drop Watchlists from the bar while it is open; tvOS's native tabs cope, this JS bar does not.
  const tabGone = isTVTabGone(currentTab, watchlists);
  useEffect(() => {
    if (tabGone) navigateHome();
  }, [tabGone, navigateHome]);

  return (
    <View style={{ flex: 1 }}>
      <SystemBars hidden={false} style='light' />
      {TV_STACK}
      <TVNavBar
        tabs={tabs}
        activeTabKey={activeTabKey}
        onTabChange={handleTabChange}
        // A page opened from a tab has the screen to itself; Back brings the bar.
        hidden={!under.current.atRoot}
        covered={covered}
        stepsAside={homeScrolled && activeTabKey === "(home)"}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 1000,
        }}
      />
    </View>
  );
}

/** Follows the route, so it draws again on every navigation: what it holds must not. */
export default function TabLayout() {
  const segments = useSegments();
  useTVHomeBackHandler();
  useOfflineStart();
  const manhwaVisible = useAdaFinSession();

  // "/" lands on this group's index, which native tabs render as a black screen.
  if (segments.at(-1) === "(tabs)") {
    return <Redirect href='/(auth)/(tabs)/(home)' />;
  }
  return IS_ANDROID_TV ? (
    <TVTabLayout />
  ) : (
    <NativeTabLayout manhwaVisible={manhwaVisible} />
  );
}

const NativeTabLayout = memo(function NativeTabLayout({
  manhwaVisible,
}: {
  manhwaVisible: boolean;
}) {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const watchlists = showsWatchlists(settings);

  const floatingTabs = useMemo<FloatingTab[]>(
    () => [
      { name: "(home)", label: t("tabs.home"), glyph: "home" },
      { name: "(libraries)", label: t("adafin.shell.watch"), glyph: "watch" },
      ...(manhwaVisible
        ? [
            {
              name: "(manhwa)",
              label: t("adafin.shell.read"),
              glyph: "read" as const,
            },
          ]
        : []),
      {
        name: "(saved)",
        label: t("adafin.shell.downloads"),
        glyph: "downloads",
      },
    ],
    [t, manhwaVisible],
  );
  const floatingSearch = useMemo<FloatingTab>(
    () => ({ name: "(search)", label: t("tabs.search"), glyph: "search" }),
    [t],
  );

  const searchTrigger = (
    <NativeTabs.Trigger
      name='(search)'
      disableAutomaticContentInsets={FLOATING_BAR}
      // On tvOS the search role turns the tab into a bare magnifier.
      role={Platform.isTV ? undefined : "search"}
      // On iOS 26 the system search field sits in the bar (`systemSearchField.ts`).
      // iOS leaves an auto-activated search tab when its field closes, and without
      // the activation iOS 27 folds the tab into the bar, hence prominent.
      disableAutomaticSearchActivation
      prominent={!Platform.isTV}
      listeners={{ tabPress: () => eventBus.emit("searchTabPressed") }}
    >
      <NativeTabs.Trigger.Label>{t("tabs.search")}</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon
        sf='magnifyingglass'
        src={require("@/assets/icons/magnifyingglass.png")}
      />
    </NativeTabs.Trigger>
  );

  const nativeTabs = (
    <NativeTabs sidebarAdaptable={false} hidden={FLOATING_BAR} {...tabBarStyle}>
      <NativeTabs.Trigger
        name='(home)'
        disableAutomaticContentInsets={FLOATING_BAR}
        listeners={{ tabPress: () => eventBus.emit("scrollToTop") }}
      >
        <NativeTabs.Trigger.Label>{t("tabs.home")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "house", selected: "house.fill" }}
          src={require("@/assets/icons/house.fill.png")}
        />
      </NativeTabs.Trigger>
      {Platform.isTV ? searchTrigger : null}
      {/* tvOS reports focus returning to the selected tab as a reselection, which pops it to
            root: a page with nothing to focus yet (a loading watchlist) closed before it showed. */}
      <NativeTabs.Trigger
        name='(tv-favorites)'
        hidden={!Platform.isTV}
        disablePopToTop
      >
        <NativeTabs.Trigger.Label>
          {t("tabs.favorites")}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf='heart.fill' />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name='(tv-watchlists)'
        hidden={!Platform.isTV || !watchlists}
        disablePopToTop
      >
        <NativeTabs.Trigger.Label>
          {t("watchlists.title")}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf='list.star' />
      </NativeTabs.Trigger>
      {/* tvOS can reselect Library while a row opens, popping its new page back to root.
            See https://docs.expo.dev/router/advanced/native-tabs/#dismiss-behavior. */}
      <NativeTabs.Trigger
        name='(libraries)'
        disableAutomaticContentInsets={FLOATING_BAR}
        disablePopToTop={Platform.isTV}
      >
        <NativeTabs.Trigger.Label>
          {Platform.isTV ? t("tabs.library") : t("adafin.shell.watch")}
        </NativeTabs.Trigger.Label>
        {Platform.isTV ? (
          <NativeTabs.Trigger.Icon
            sf='rectangle.stack.fill'
            src={require("@/assets/icons/rectangle.stack.fill.png")}
          />
        ) : (
          <NativeTabs.Trigger.Icon
            sf={{ default: "tv", selected: "tv.fill" }}
            src={require("@/assets/icons/material.tv.png")}
          />
        )}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name='(manhwa)'
        disableAutomaticContentInsets={FLOATING_BAR}
        hidden={Platform.isTV || !manhwaVisible}
      >
        <NativeTabs.Trigger.Label>
          {t("adafin.shell.read")}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "book", selected: "book.fill" }}
          src={require("@/assets/icons/material.menu_book.png")}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name='(saved)'
        disableAutomaticContentInsets={FLOATING_BAR}
        hidden={Platform.isTV}
      >
        <NativeTabs.Trigger.Label>
          {t("adafin.shell.downloads")}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{
            default: "arrow.down.circle",
            selected: "arrow.down.circle.fill",
          }}
          src={require("@/assets/icons/material.download.png")}
        />
      </NativeTabs.Trigger>
      {!Platform.isTV ? searchTrigger : null}
      {/* Hidden: the account sheet holds its settings. Kept for the TV pages that import from it. */}
      <NativeTabs.Trigger
        name='(more)'
        disableAutomaticContentInsets={FLOATING_BAR}
        hidden
      >
        <NativeTabs.Trigger.Label>{t("tabs.more")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf='ellipsis'
          src={require("@/assets/icons/ellipsis.png")}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name='(tv-settings)'
        hidden={!Platform.isTV}
        disablePopToTop
      >
        <NativeTabs.Trigger.Label>
          {t("tabs.settings")}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf='gearshape.fill' />
      </NativeTabs.Trigger>
    </NativeTabs>
  );

  return (
    <TabBarTopProvider>
      <View style={{ flex: 1 }}>
        <SystemBars hidden={false} style='light' />
        {FLOATING_BAR ? (
          <AndroidTabScene
            tabs={floatingTabs}
            search={floatingSearch}
            underBar={<MiniBarScrim />}
          >
            {nativeTabs}
          </AndroidTabScene>
        ) : (
          nativeTabs
        )}
        <RemoteWatcher />
        <MiniPlayerBar />
        <RemoteBar />
        <LeftVideoBar />
        <MusicPlaybackEngine />
      </View>
    </TabBarTopProvider>
  );
});
