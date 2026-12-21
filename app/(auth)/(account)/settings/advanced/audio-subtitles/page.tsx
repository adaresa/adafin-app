import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdvancedSubtitleSettings } from "@/features/settings/AdvancedSubtitleSettings";
import { MediaProvider } from "@/features/settings/MediaContext";
import { useDismissKeyboardOnLeave } from "@/hooks/useDismissKeyboardOnLeave";

export default function AdvancedAudioSubtitlesPage() {
  useDismissKeyboardOnLeave();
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
        <MediaProvider>
          <AdvancedSubtitleSettings />
        </MediaProvider>
      </View>
    </ScrollView>
  );
}
