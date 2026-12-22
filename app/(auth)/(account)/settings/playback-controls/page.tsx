import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdvancedLink } from "@/features/settings/AdvancedLink";
import { MediaToggles } from "@/features/settings/MediaToggles";
import { PlaybackControlsSettings } from "@/features/settings/PlaybackControlsSettings";
import { QualitySettings } from "@/features/settings/QualitySettings";
import { ADVANCED_SETTINGS_HREF } from "@/features/shell/routes";

export default function PlaybackControlsPage() {
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior='automatic'
      contentContainerStyle={{
        paddingLeft: insets.left,
        paddingRight: insets.right,
        paddingBottom: insets.bottom,
      }}
    >
      <View
        className='p-4 flex flex-col'
        style={{ paddingTop: Platform.OS === "android" ? 10 : 0 }}
      >
        <QualitySettings />
        <PlaybackControlsSettings />
        <MediaToggles className='mb-4' />
        <AdvancedLink href={ADVANCED_SETTINGS_HREF} />
      </View>
    </ScrollView>
  );
}
