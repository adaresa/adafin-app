import { ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/adafin/design/colors";
import { DownloadSettings } from "@/adafin/downloads/DownloadSettings";

/**
 * The account sheet's Downloads settings: since M12 the unified ones (the
 * cellular rule and smart downloads for both engines, storage for both).
 * Upstream's video storage bar stays in Settings → Storage.
 */
export function DownloadSettingsScreen() {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentInsetAdjustmentBehavior='automatic'
      contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
    >
      <DownloadSettings />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
});
