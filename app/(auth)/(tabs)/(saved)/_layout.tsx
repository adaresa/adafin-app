import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  commonScreenOptions,
  nestedTabPageScreenOptions,
  useTabStackScreenOptions,
} from "@/components/stacks/NestedTabPageStack";
import { TabPages } from "@/features/shell/TabPages";
import { tabRootHeaderOptions } from "@/features/shell/TabRootHeader";

// The Downloads tab. Named `(saved)`: a tab group must sort after `(home)`.
// `items/page`, `series/[id]` and `manhwa/series/[seriesId]` re-export shared routes so
// a download opens in this tab (Expo Router prefers the copy in the user's group).
export const unstable_settings = { anchor: "index" };

const SHARED_HERE = ["items/page", "series/[id]"];

export default function SavedLayout() {
  const tabStackOptions = useTabStackScreenOptions();
  const { t } = useTranslation();
  return (
    <TabPages tab='(saved)'>
      <Stack screenOptions={tabStackOptions}>
        <Stack.Screen
          name='index'
          options={{
            ...tabRootHeaderOptions,
            // Downloads draws its own top in glass; the title stays for the back button.
            headerShown: false,
            headerTitle: t("adafin.shell.downloads"),
          }}
        />
        {Object.entries(nestedTabPageScreenOptions)
          .filter(([name]) => SHARED_HERE.includes(name))
          .map(([name, options]) => (
            <Stack.Screen key={name} name={name} options={options} />
          ))}
        <Stack.Screen
          name='manhwa/series/[seriesId]'
          options={commonScreenOptions}
        />
        <Stack.Screen
          name='music/downloaded/[titleId]'
          options={commonScreenOptions}
        />
      </Stack>
    </TabPages>
  );
}
