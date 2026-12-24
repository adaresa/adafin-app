import { Stack } from "expo-router";
import {
  nestedTabPageScreenOptions,
  stackScreenOptions,
} from "@/components/stacks/NestedTabPageStack";
import { TabPages } from "@/features/shell/TabPages";

export default function TVFavoritesLayout() {
  return (
    <TabPages tab='(tv-favorites)'>
      <Stack screenOptions={stackScreenOptions}>
        <Stack.Screen name='index' options={{ headerShown: false }} />
        {Object.entries(nestedTabPageScreenOptions).map(([name, options]) => (
          <Stack.Screen key={name} name={name} options={options} />
        ))}
      </Stack>
    </TabPages>
  );
}
