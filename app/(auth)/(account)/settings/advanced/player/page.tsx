import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GestureControls } from "@/features/settings/GestureControls";
import { MpvVoSettings } from "@/features/settings/MpvVoSettings";
import { PlayerBehaviorSettings } from "@/features/settings/PlayerBehaviorSettings";
import { VideoPlayerSelector } from "@/features/settings/VideoPlayerSelector";

export default function AdvancedPlayerPage() {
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
        <VideoPlayerSelector className='mb-4' />
        <GestureControls className='mb-4' />
        <PlayerBehaviorSettings />
        <MpvVoSettings />
      </View>
    </ScrollView>
  );
}
