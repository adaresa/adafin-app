import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MpvBufferSettings } from "@/features/settings/MpvBufferSettings";
import { AutoQualitySettings } from "@/features/settings/QualitySettings";

export default function AdvancedStreamingPage() {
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
        <AutoQualitySettings />
        <MpvBufferSettings />
      </View>
    </ScrollView>
  );
}
