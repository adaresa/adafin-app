import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { tabRootHeaderOptions } from "@/adafin/shell/tabRootHeader";
import {
  commonScreenOptions,
  nestedTabPageScreenOptions,
  stackScreenOptions,
  watchlistSheetScreenOptions,
} from "@/components/stacks/NestedTabPageStack";

// Adafin (M13): Your requests opened from the account sheet has Search's
// root under it, so it has a way back (FORK.md, "Search & Add"). As Watch.
export const unstable_settings = Platform.isTV ? {} : { anchor: "index" };

export default function SearchLayout() {
  const { t } = useTranslation();
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen
        name='index'
        options={{
          // Adafin: Tide's title on the phone (M13, FORK.md "Search & Add").
          ...(Platform.isTV ? {} : tabRootHeaderOptions),
          headerShown: !Platform.isTV,
          headerTitle: t("tabs.search"),
          headerBlurEffect: "none",
          headerTransparent: Platform.OS === "ios",
          headerShadowVisible: false,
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
          headerBlurEffect: "none",
          headerTransparent: Platform.OS === "ios",
          headerShadowVisible: false,
        }}
      />
      <Stack.Screen name='seerr/page' options={commonScreenOptions} />
      <Stack.Screen
        name='seerr/person/[personId]'
        options={commonScreenOptions}
      />
      <Stack.Screen
        name='seerr/company/[companyId]'
        options={commonScreenOptions}
      />
      <Stack.Screen
        name='seerr/genre/[genreId]'
        options={commonScreenOptions}
      />
      {/* Adafin (M13): Your requests, and a manhwa series found by Search. */}
      <Stack.Screen
        name='requests'
        options={{
          ...commonScreenOptions,
          title: t("adafin.search.your_requests"),
          headerTitleStyle: tabRootHeaderOptions.headerTitleStyle,
        }}
      />
      <Stack.Screen
        name='manhwa/series/[seriesId]'
        options={commonScreenOptions}
      />
    </Stack>
  );
}
