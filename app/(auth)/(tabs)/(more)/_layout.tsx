import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { HeaderButton } from "@/components/common/HeaderButton";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import {
  nestedTabPageScreenOptions,
  useTabStackScreenOptions,
  watchlistSheetScreenOptions,
} from "@/components/stacks/NestedTabPageStack";
import { TabPages } from "@/features/shell/TabPages";
import useRouter from "@/hooks/useAppRouter";
import { useStreamystatsEnabled } from "@/hooks/useWatchlists";

// The menu sits under every page of this tab, so a page pushed from another
// tab still gets a back button to it. `(more)` sorts after `(home)`, so the
// anchor keeps cold boot on Home.
export const unstable_settings = { anchor: "index" };

export default function MoreLayout() {
  // Its menu doesn't clear the floating bar: every page here stops above it.
  const tabStackOptions = useTabStackScreenOptions({ rootUnderBar: false });
  const { t } = useTranslation();
  const router = useRouter();
  const streamystatsEnabled = useStreamystatsEnabled();

  return (
    <TabPages tab='(more)'>
      <Stack screenOptions={tabStackOptions}>
        <Stack.Screen
          name='index'
          options={{
            headerShown: !Platform.isTV,
            headerTitle: t("tabs.more"),
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='favorites/index'
          options={{
            headerShown: !Platform.isTV,
            headerTitle: t("tabs.favorites"),
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='watchlists/index'
          options={{
            headerShown: !Platform.isTV,
            headerTitle: t("watchlists.title"),
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
            headerRight: streamystatsEnabled
              ? () => (
                  <HeaderButton
                    onPress={() => router.push("/watchlists/create")}
                  >
                    <HeaderIcon name='add' />
                  </HeaderButton>
                )
              : undefined,
          }}
        />
        <Stack.Screen
          name='sessions/index'
          options={{
            title: t("home.sessions.title"),
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings'
          options={{
            title: t("home.settings.settings_title"),
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='companion-login'
          options={{
            title: t("companion_login.title"),
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings/playback-controls/page'
          options={{
            title: t("home.settings.playback_controls.title"),
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings/audio-subtitles/page'
          options={{
            title: t("home.settings.audio_subtitles.title"),
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings/segment-skip/page'
          options={{
            title: t("home.settings.other.segment_skip_settings"),
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings/appearance/page'
          options={{
            title: t("home.settings.appearance.title"),
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings/music/page'
          options={{
            title: t("home.settings.music.title"),
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings/hide-libraries/page'
          options={{
            title: t("home.settings.other.hide_libraries"),
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings/plugins/page'
          options={{
            title: t("home.settings.plugins.plugins_title"),
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings/plugins/marlin-search/page'
          options={{
            title: "Marlin Search",
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings/plugins/seerr/page'
          options={{
            title: "Seerr",
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings/plugins/streamystats/page'
          options={{
            title: "Streamystats",
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings/plugins/kefinTweaks/page'
          options={{
            title: "KefinTweaks",
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings/logs/page'
          options={{
            title: t("home.settings.logs.logs_title"),
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        {(
          [
            ["settings/about/page", t("adafin.about.title")],
            ["settings/about/licenses", t("adafin.about.open_source_licenses")],
            ["settings/about/player", t("adafin.about.player_title")],
            // The text screen sets its own title, the licence it shows.
            ["settings/about/license", ""],
          ] as const
        ).map(([name, title]) => (
          <Stack.Screen
            key={name}
            name={name}
            options={{
              title,
              headerShown: !Platform.isTV,
              headerBlurEffect: "none",
              headerTransparent: Platform.OS === "ios",
              headerShadowVisible: false,
            }}
          />
        ))}
        <Stack.Screen
          name='settings/network/page'
          options={{
            title: t("home.settings.network.title"),
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='settings/notifications/page'
          options={{
            title: t("home.settings.notifications.title"),
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        {Object.entries(nestedTabPageScreenOptions).map(([name, options]) => (
          <Stack.Screen key={name} name={name} options={options} />
        ))}
        {Object.entries(watchlistSheetScreenOptions(t)).map(
          ([name, options]) => (
            <Stack.Screen key={name} name={name} options={options} />
          ),
        )}
        <Stack.Screen
          name='collections/[collectionId]'
          options={{
            title: "",
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
      </Stack>
    </TabPages>
  );
}
