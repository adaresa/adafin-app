import { Stack } from "expo-router";
import { stackScreenOptions } from "@/components/stacks/NestedTabPageStack";
import { TabPages } from "@/features/shell/TabPages";

export default function TVSettingsLayout() {
  return (
    <TabPages tab='(tv-settings)'>
      <Stack screenOptions={stackScreenOptions}>
        <Stack.Screen name='index' options={{ headerShown: false }} />
        <Stack.Screen name='advanced/[page]' options={{ headerShown: false }} />
      </Stack>
    </TabPages>
  );
}
