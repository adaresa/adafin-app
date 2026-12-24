import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  commonScreenOptions,
  useTabStackScreenOptions,
} from "@/components/stacks/NestedTabPageStack";
import { tabRoot } from "@/features/shell/routes";
import { TabPages } from "@/features/shell/TabPages";
import { tabRootHeaderOptions } from "@/features/shell/TabRootHeader";

// The Read tab (features/manhwa/); the reader is full screen at app/(auth)/manhwa-reader.
// The anchor gives a page reached from outside a back button; `(manhwa)` sorts after `(home)`.
export const unstable_settings = { anchor: tabRoot("read") };

export default function ManhwaLayout() {
  const tabStackOptions = useTabStackScreenOptions();
  const { t } = useTranslation();
  return (
    <TabPages tab='(manhwa)'>
      <Stack screenOptions={tabStackOptions}>
        <Stack.Screen
          name={tabRoot("read")}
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
    </TabPages>
  );
}
