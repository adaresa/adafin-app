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

// Every tab group's index matches `/`; Expo Router prefers a group's own anchor, then
// alphabetical order, so anchoring `(home)` keeps cold boot on Home. Never anchor a tab
// group that sorts before `(home)`. The anchor also gives a deep link a back button.
export const unstable_settings = { anchor: "index" };

export default function IndexLayout() {
  const { t } = useTranslation();

  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen
        name='index'
        options={{
          ...tabRootHeaderOptions,
          // Home draws the mark and these buttons over its featured hero.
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
