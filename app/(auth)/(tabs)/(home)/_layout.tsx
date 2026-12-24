import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import {
  nestedTabPageScreenOptions,
  useTabStackScreenOptions,
  watchlistSheetScreenOptions,
} from "@/components/stacks/NestedTabPageStack";
import { TabPages } from "@/features/shell/TabPages";
import { tabRootHeaderOptions } from "@/features/shell/TabRootHeader";

// Every tab group's index matches `/`; Expo Router prefers a group's own anchor, then
// alphabetical order, so anchoring `(home)` keeps cold boot on Home. Never anchor a tab
// group that sorts before `(home)`. The anchor also gives a deep link a back button.
export const unstable_settings = { anchor: "index" };

export default function IndexLayout() {
  const tabStackOptions = useTabStackScreenOptions();
  const { t } = useTranslation();

  return (
    <TabPages tab='(home)'>
      <Stack screenOptions={tabStackOptions}>
        <Stack.Screen
          name='index'
          options={{
            ...tabRootHeaderOptions,
            // Home draws its own top (`TabRootHeader`); the title stays for the back button.
            headerShown: false,
            headerTitle: t("tabs.home"),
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
            headerBlurEffect: "prominent",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
      </Stack>
    </TabPages>
  );
}
