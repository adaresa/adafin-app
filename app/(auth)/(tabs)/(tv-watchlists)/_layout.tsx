import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  nestedTabPageScreenOptions,
  stackScreenOptions,
  watchlistSheetScreenOptions,
} from "@/components/stacks/NestedTabPageStack";
import { TabPages } from "@/features/shell/TabPages";

export default function TVWatchlistsLayout() {
  const { t } = useTranslation();

  return (
    <TabPages tab='(tv-watchlists)'>
      <Stack screenOptions={stackScreenOptions}>
        <Stack.Screen name='index' options={{ headerShown: false }} />
        {Object.entries(nestedTabPageScreenOptions).map(([name, options]) => (
          <Stack.Screen key={name} name={name} options={options} />
        ))}
        {Object.entries(watchlistSheetScreenOptions(t)).map(
          ([name, options]) => (
            <Stack.Screen key={name} name={name} options={options} />
          ),
        )}
      </Stack>
    </TabPages>
  );
}
