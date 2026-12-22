import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { HeaderButton } from "@/components/common/HeaderButton";
import { stackScreenOptions } from "@/components/stacks/NestedTabPageStack";
import { TideIcon } from "@/design/components/TideIcon";
import { ACCOUNT_SCREENS } from "@/features/shell/accountScreens";
import useRouter from "@/hooks/useAppRouter";

// The account sheet and More's pages, a modal stack above the tabs that keeps More's URLs.
// The sheet is `account`, not `index`: an index would match `/` and could open at launch.
export const unstable_settings = { anchor: "account" };

export default function AccountLayout() {
  const { t } = useTranslation();
  const router = useRouter();
  // A page opened by a link is the first of the sheet, so iOS gives it no back
  // button. Android's leads out of the sheet.
  const closeButton = () => (
    <HeaderButton
      placement='left'
      onPress={() => router.back()}
      accessibilityRole='button'
      accessibilityLabel={t("common.close")}
    >
      <TideIcon name='close' size={16} />
    </HeaderButton>
  );
  return (
    <Stack
      screenOptions={({ navigation, route }) => ({
        ...stackScreenOptions,
        ...(Platform.OS === "ios" &&
        navigation.getState().routes[0]?.key === route.key
          ? { headerLeft: closeButton }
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
            ...(title && "drawsTitle" in title ? { headerTitle: "" } : {}),
          }}
        />
      ))}
    </Stack>
  );
}
