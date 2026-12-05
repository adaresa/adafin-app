import { ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/design/colors";
import { DownloadSettings } from "@/features/downloads/DownloadSettings";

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
