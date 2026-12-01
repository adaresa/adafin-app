import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { AccountButton } from "@/adafin/shell/AccountButton";
import { tabRootHeaderOptions } from "@/adafin/shell/tabRootHeader";
import {
  commonScreenOptions,
  stackScreenOptions,
} from "@/components/stacks/NestedTabPageStack";

// Adafin's Read tab (the Manhwa tab until M8). The screens live in adafin/manhwa/library; these route
// files only place them. The reader is not here: it is full screen, above the
// tabs, at app/(auth)/manhwa-reader. The anchor seeds the library under a page
// reached from outside the tab, so it always has a back button. `(manhwa)`
// sorts after `(home)`, so cold boot still lands on Home.
export const unstable_settings = { anchor: "index" };

export default function ManhwaLayout() {
  const { t } = useTranslation();
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen
        name='index'
        options={{
          ...tabRootHeaderOptions,
          headerShown: !Platform.isTV,
          headerTitle: t("adafin.shell.read"),
          headerBlurEffect: "none",
          headerTransparent: Platform.OS === "ios",
          headerShadowVisible: false,
          headerRight: () => <AccountButton />,
        }}
      />
      <Stack.Screen
        name='manhwa/series/[seriesId]'
        options={commonScreenOptions}
      />
      <Stack.Screen
        name='manhwa/downloads'
        options={{
          ...commonScreenOptions,
          headerTitle: t("adafin.downloads.title"),
        }}
      />
    </Stack>
  );
}
