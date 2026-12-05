import { useTranslation } from "react-i18next";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HideLibrariesSettings } from "@/components/list/HideLibrariesSettings";

export default function AppearanceHideLibrariesPage() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();

  return (
    <HideLibrariesSettings
      title={t("home.settings.other.hide_libraries")}
      className='px-4 pt-4'
      wrap={(content) => (
        <ScrollView
          contentInsetAdjustmentBehavior='automatic'
          contentContainerStyle={{
            paddingLeft: insets.left,
            paddingRight: insets.right,
          }}
        >
          {content}
        </ScrollView>
      )}
    />
  );
}
