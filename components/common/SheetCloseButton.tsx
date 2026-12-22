import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { TideIcon } from "@/design/components/TideIcon";
import useRouter from "@/hooks/useAppRouter";
import { HeaderButton } from "./HeaderButton";

function SheetCloseButton() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <HeaderButton
      placement='left'
      onPress={() => router.back()}
      accessibilityRole='button'
      accessibilityLabel={t("common.close")}
    >
      <TideIcon name='close' size={16} />
    </HeaderButton>
  );
}

/**
 * For the first page of a sheet that is a route: iOS gives it no back button,
 * while Android's leads out of the sheet.
 */
export const sheetCloseOptions =
  Platform.OS === "ios" ? { headerLeft: () => <SheetCloseButton /> } : {};
