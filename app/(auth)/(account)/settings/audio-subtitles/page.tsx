import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdvancedLink } from "@/features/settings/AdvancedLink";
import { MediaProvider } from "@/features/settings/MediaContext";
import { SubtitleToggles } from "@/features/settings/SubtitleToggles";

export default function AudioSubtitlesPage() {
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
          <SubtitleToggles className='mb-4' />
        </MediaProvider>
        <AdvancedLink href='/settings/advanced/audio-subtitles/page' />
      </View>
    </ScrollView>
  );
}
