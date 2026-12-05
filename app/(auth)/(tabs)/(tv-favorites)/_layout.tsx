import { Stack } from "expo-router";
import {
  nestedTabPageScreenOptions,
  stackScreenOptions,
} from "@/components/stacks/NestedTabPageStack";

export default function TVFavoritesLayout() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name='index' options={{ headerShown: false }} />
      {Object.entries(nestedTabPageScreenOptions).map(([name, options]) => (
        <Stack.Screen key={name} name={name} options={options} />
      ))}
    </Stack>
  );
}
