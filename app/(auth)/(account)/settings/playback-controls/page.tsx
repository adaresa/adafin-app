import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GestureControls } from "@/features/settings/GestureControls";
import { MediaProvider } from "@/features/settings/MediaContext";
import { MediaToggles } from "@/features/settings/MediaToggles";
import { MpvBufferSettings } from "@/features/settings/MpvBufferSettings";
import { MpvVoSettings } from "@/features/settings/MpvVoSettings";
import { PlaybackControlsSettings } from "@/features/settings/PlaybackControlsSettings";
import { QualitySettings } from "@/features/settings/QualitySettings";
import { VideoPlayerSelector } from "@/features/settings/VideoPlayerSelector";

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
        <View>
          <QualitySettings />
          <VideoPlayerSelector className='mb-4' />
          <MediaProvider>
            <MediaToggles className='mb-4' />
            <GestureControls className='mb-4' />
            <PlaybackControlsSettings />
            <MpvBufferSettings />
            <MpvVoSettings />
          </MediaProvider>
        </View>
      </View>
    </ScrollView>
  );
}
