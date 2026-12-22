import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { barTitleOptions } from "@/components/common/BarTitle";
import { sheetCloseOptions } from "@/components/common/SheetCloseButton";
import { stackScreenOptions } from "@/components/stacks/NestedTabPageStack";
import { ACCOUNT_SCREENS } from "@/features/shell/accountScreens";

// The account sheet and More's pages, a modal stack above the tabs that keeps More's URLs.
// The sheet is `account`, not `index`: an index would match `/` and could open at launch.
export const unstable_settings = { anchor: "account" };

export default function AccountLayout() {
  const { t } = useTranslation();
  return (
    <Stack
      screenOptions={({ navigation, route }) => ({
        ...stackScreenOptions,
        ...(navigation.getState().routes[0]?.key === route.key
          ? sheetCloseOptions
          : {}),
      })}
    >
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
            ...(title && "drawsTitle" in title
              ? { headerTitle: "" }
              : barTitleOptions),
          }}
        />
      ))}
    </Stack>
  );
}
