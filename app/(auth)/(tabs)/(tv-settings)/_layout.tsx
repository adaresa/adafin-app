import { Stack } from "expo-router";
import { stackScreenOptions } from "@/components/stacks/NestedTabPageStack";

export default function TVSettingsLayout() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name='index' options={{ headerShown: false }} />
    </Stack>
  );
}
