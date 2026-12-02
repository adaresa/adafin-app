import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { stackScreenOptions } from "@/components/stacks/NestedTabPageStack";
import { ACCOUNT_SCREENS } from "@/features/shell/accountScreens";

// The account sheet and the More pages (Settings, Sessions, Pair with phone),
// a modal stack above the tabs. Its pages keep More's URLs (`/settings/...`,
// `/sessions`), so pushes and links to them land here. The sheet is
// `account`, not `index`: an index here would match `/` and could open this
// stack at launch instead of Home. The anchor puts the sheet under a page
// reached by a link.
export const unstable_settings = { anchor: "account" };

export default function AccountLayout() {
  const { t } = useTranslation();
  return (
    <Stack screenOptions={stackScreenOptions}>
      {Object.entries(ACCOUNT_SCREENS).map(([name, title]) => (
        <Stack.Screen
          key={name}
          name={name}
          options={{
            headerShown:
              !Platform.isTV && !(title && "header" in title && !title.header),
            headerBlurEffect: "none",
            headerTransparent: Platform.OS === "ios",
            headerShadowVisible: false,
            ...(title && "key" in title ? { title: t(title.key) } : {}),
            ...(title && "text" in title ? { title: title.text } : {}),
            ...(title === null ? { title: "" } : {}),
          }}
        />
      ))}
    </Stack>
  );
}
