import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { HeaderButtonGroup } from "@/components/common/HeaderButton";
import {
  nestedTabPageScreenOptions,
  stackScreenOptions,
  watchlistSheetScreenOptions,
} from "@/components/stacks/NestedTabPageStack";
import { AccountButton } from "@/features/shell/AccountButton";
import { tabRootHeaderOptions } from "@/features/shell/tabRootHeader";
import { SyncPlayButton } from "@/features/syncplay/SyncPlayButton";

const Chromecast = Platform.isTV ? null : require("@/components/Chromecast");

// Keeps cold boot on the Home tab.
//
// Every tab group has an `index` route, so all of them match the launch URL
// `/`. Expo Router prefers a route that is its own group's anchor, then the
// alphabetical group order, so anchoring `(home)` keeps it ahead of the
// anchored `(libraries)`. Do NOT add `anchor` to a tab group that sorts before
// `(home)`, or the app boots into that tab. An `anchor` on the `(tabs)` layout
// itself does not help: it only seeds the tab under the one the URL resolved to.
//
// The anchor also seeds the home list under a deep link into a home sub-page,
// so the native stack renders a back button.
export const unstable_settings = { anchor: "index" };

export default function IndexLayout() {
  const { t } = useTranslation();

  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen
        name='index'
        options={{
          // Tide's title; the account sheet's avatar after what is used while
          // watching.
          ...tabRootHeaderOptions,
          // No header on the phone either; Home draws the mark and these
          // buttons over its featured hero.
          headerShown: false,
          headerTitle: t("tabs.home"),
          headerBlurEffect: "none",
          headerTransparent: Platform.OS === "ios",
          headerShadowVisible: false,
          headerRight: () =>
            Platform.isTV ? null : (
              <HeaderButtonGroup>
                <Chromecast.Chromecast />
                <SyncPlayButton />
                <AccountButton />
              </HeaderButtonGroup>
            ),
        }}
      />
      <Stack.Screen
        name='downloads/index'
        options={{
          headerShown: !Platform.isTV,
          headerBlurEffect: "none",
          headerTransparent: Platform.OS === "ios",
          title: t("home.downloads.downloads_title"),
        }}
      />
      {Object.entries(nestedTabPageScreenOptions).map(([name, options]) => (
        <Stack.Screen key={name} name={name} options={options} />
      ))}
      {Object.entries(watchlistSheetScreenOptions(t)).map(([name, options]) => (
        <Stack.Screen key={name} name={name} options={options} />
      ))}
      <Stack.Screen
        name='collections/[collectionId]'
        options={{
          title: "",
          headerShown: !Platform.isTV,
          headerBlurEffect: "prominent",
          headerTransparent: Platform.OS === "ios",
          headerShadowVisible: false,
        }}
      />
    </Stack>
  );
}
