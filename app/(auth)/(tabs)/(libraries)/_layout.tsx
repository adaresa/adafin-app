import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { barTitleOptions } from "@/components/common/BarTitle";
import {
  nestedTabPageScreenOptions,
  useTabStackScreenOptions,
  watchlistSheetScreenOptions,
} from "@/components/stacks/NestedTabPageStack";
import { tabRoot } from "@/features/shell/routes";
import { TabPages } from "@/features/shell/TabPages";
import { tabRootHeaderOptions } from "@/features/shell/TabRootHeader";
import { useSettings } from "@/utils/atoms/settings";

// Deep entries pushed from outside the tab ("See All", a library row in
// another tab) otherwise build the stack as just [detail], with no back
// button and the tab pinned there; the anchor seeds the library list under it.
// Not on TV: its "See All" collapses the stack to [detail] and handles Back
// itself (features/watch/LibraryPage.tsx).
export const unstable_settings = Platform.isTV
  ? {}
  : { anchor: tabRoot("watch") };

export default function IndexLayout() {
  const tabStackOptions = useTabStackScreenOptions();
  const { settings } = useSettings();
  const { t } = useTranslation();

  if (!settings?.libraryOptions) return null;

  return (
    <TabPages tab='(libraries)'>
      <Stack screenOptions={tabStackOptions}>
        <Stack.Screen
          name={tabRoot("watch")}
          options={{
            // The Watch tab draws its own top (`TabRootHeader`); the title stays for the back button.
            ...tabRootHeaderOptions,
            headerShown: false,
            headerTitle: t("adafin.shell.watch"),
          }}
        />
        <Stack.Screen
          name='[libraryId]'
          options={{
            title: "",
            headerShown: !Platform.isTV,
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name='upcoming'
          options={{
            title: t("upcoming.title"),
            ...barTitleOptions,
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
