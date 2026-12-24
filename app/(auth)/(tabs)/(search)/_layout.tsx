import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import {
  commonScreenOptions,
  nestedTabPageScreenOptions,
  useTabStackScreenOptions,
  watchlistSheetScreenOptions,
} from "@/components/stacks/NestedTabPageStack";
import { USES_SYSTEM_SEARCH_FIELD } from "@/features/search/systemSearchField";
import { AccountButton } from "@/features/shell/AccountButton";
import { tabRoot } from "@/features/shell/routes";
import { TabPages } from "@/features/shell/TabPages";
import { tabRootHeaderOptions } from "@/features/shell/TabRootHeader";

// Your requests, opened from the account sheet, has Search's root under it,
// so it has a way back, as Watch does.
export const unstable_settings = Platform.isTV
  ? {}
  : { anchor: tabRoot("search") };

export default function SearchLayout() {
  const tabStackOptions = useTabStackScreenOptions();
  const { t } = useTranslation();
  return (
    <TabPages tab='(search)'>
      <Stack screenOptions={tabStackOptions}>
        <Stack.Screen
          name={tabRoot("search")}
          options={{
            // The page draws its own top (`TabRootHeader`); the title stays for the
            // back button. iOS 26 keeps the bar, transparent, for the system search
            // field it puts in the tab bar (`systemSearchField.ts`), and the account
            // button goes in it: a transparent bar still takes the taps in its frame.
            ...(Platform.isTV ? {} : tabRootHeaderOptions),
            headerTitle: t("tabs.search"),
            ...(USES_SYSTEM_SEARCH_FIELD
              ? {
                  headerShown: true,
                  headerTransparent: true,
                  // The stack's scrim would cover the title the page draws there.
                  headerBackground: undefined,
                  headerLargeTitle: false,
                  headerShadowVisible: false,
                  headerTitleStyle: {
                    ...tabRootHeaderOptions.headerTitleStyle,
                    color: "transparent",
                  },
                  scrollEdgeEffects: { top: "hidden" },
                  // In the bar, so the bar takes its tap; iOS's glass is its disc.
                  headerRight: () => <AccountButton inBar />,
                }
              : { headerShown: false }),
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
        {/* Your requests, and a manhwa series found by Search. */}
        <Stack.Screen
          name='requests'
          options={{
            ...commonScreenOptions,
            // The page draws its own; this one is for the pages opened from it.
            title: t("adafin.search.your_requests"),
            headerTitle: "",
          }}
        />
        {/* All of a Discover row, and the manhwa to request, by genre too. */}
        <Stack.Screen name='discover/[row]' options={commonScreenOptions} />
        <Stack.Screen
          name='manhwa/browse/[mode]'
          options={commonScreenOptions}
        />
        <Stack.Screen
          name='manhwa/series/[seriesId]'
          options={commonScreenOptions}
        />
      </Stack>
    </TabPages>
  );
}
