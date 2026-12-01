import { useAtomValue } from "jotai";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/adafin/design/colors";
import { ManhwaDownloadSettings } from "@/adafin/manhwa/downloads/DownloadsScreen";
import { manhwaTabVisibleAtom } from "@/adafin/manhwa/session/state";
import { StorageSettings } from "@/components/settings/StorageSettings";

/**
 * The account sheet's Downloads settings: the video downloads' storage (as
 * More → Settings showed it, where it also stays) and, with manhwa, the
 * chapters' cellular and delete-after-reading switches. One cellular rule for
 * both engines comes with M12.
 */
export function DownloadSettingsScreen() {
  const insets = useSafeAreaInsets();
  const manhwa = useAtomValue(manhwaTabVisibleAtom);
  return (
    <ScrollView
      style={styles.screen}
      contentInsetAdjustmentBehavior='automatic'
      contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
    >
      <View style={styles.storage}>
        <StorageSettings />
      </View>
      {manhwa ? <ManhwaDownloadSettings /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  storage: { paddingHorizontal: 16, paddingTop: 8 },
});
