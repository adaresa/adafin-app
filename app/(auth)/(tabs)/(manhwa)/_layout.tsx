import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  commonScreenOptions,
  stackScreenOptions,
} from "@/components/stacks/NestedTabPageStack";
import { tabRootHeaderOptions } from "@/features/shell/tabRootHeader";

// The Read tab (features/manhwa/); the reader is full screen at app/(auth)/manhwa-reader.
// The anchor gives a page reached from outside a back button; `(manhwa)` sorts after `(home)`.
export const unstable_settings = { anchor: "index" };

export default function ManhwaLayout() {
  const { t } = useTranslation();
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen
        name='index'
        options={{
          ...tabRootHeaderOptions,
          // The tab draws its own top; the title stays for the back button.
          headerShown: false,
          headerTitle: t("adafin.shell.read"),
        }}
      />
      <Stack.Screen
        name='manhwa/series/[seriesId]'
        options={commonScreenOptions}
      />
    </Stack>
  );
}
