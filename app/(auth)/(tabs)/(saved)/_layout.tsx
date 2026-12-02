import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { tabRootHeaderOptions } from "@/adafin/shell/tabRootHeader";
import {
  commonScreenOptions,
  nestedTabPageScreenOptions,
  stackScreenOptions,
} from "@/components/stacks/NestedTabPageStack";

// Adafin: the Downloads tab (FORK.md, "The tab shell").
//
// Named `(saved)`, not `(downloads)`: a tab group must sort after `(home)`, or
// a shared route pushed from outside the tabs opens in it, and an anchored one
// takes cold boot (.claude/learned-facts/
// shared-route-from-outside-tabs-lands-in-first-group.md).
//
// A downloaded movie or series opens here, in this tab: `items/page` and
// `series/[id]` re-export the shared routes, which makes them this group's own
// (Expo Router prefers the copy in the group the user is in). Since M12 a
// downloaded manhwa series does too: `manhwa/series/[seriesId]` re-exports
// Read's page, under the same `manhwa/` prefix so it never meets
// `series/[id]`. Pages further
// in that this group lacks (a person, a collection) open in Home's copy. That
// keeps the shared group's folder name, and every upstream file in it, as is.
export const unstable_settings = { anchor: "index" };

const SHARED_HERE = ["items/page", "series/[id]"];

export default function SavedLayout() {
  const { t } = useTranslation();
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen
        name='index'
        options={{
          ...tabRootHeaderOptions,
          // M12: Downloads draws its own top in glass (its title and the
          // ⋯ menu); the title stays for the back button.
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
    </Stack>
  );
}
