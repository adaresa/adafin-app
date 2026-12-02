import { ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DownloadSettings } from "@/adafin/downloads/DownloadSettings";
import { tide } from "@/design/colors";

/**
 * The account sheet's Downloads settings: the unified ones (the cellular rule
 * and smart downloads for both engines, storage for both). The video storage
 * bar stays in Settings → Storage.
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
