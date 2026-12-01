import { useNavigation } from "expo-router";
import { useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/adafin/design/colors";
import { SegmentedControl } from "@/adafin/design/components/SegmentedControl";
import { layout } from "@/adafin/design/space";
import { DownloadsScreen as ChapterDownloads } from "@/adafin/manhwa/downloads/DownloadsScreen";
import { manhwaTabVisibleAtom } from "@/adafin/manhwa/session/state";
import VideoDownloads from "@/app/(auth)/(tabs)/(home)/downloads/index";

export type DownloadsSegment = "videos" | "chapters";

/**
 * The Downloads tab (design brief §2.2). Until M12 makes one screen of both
 * engines, it shows upstream's video downloads and, when the server offers
 * manhwa, the chapter downloads beside them behind a segmented control. Both
 * screens are used as they are.
 */
export function DownloadsTabScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const manhwa = useAtomValue(manhwaTabVisibleAtom);
  const [segment, setSegment] = useState<DownloadsSegment>("videos");
  const showing = manhwa ? segment : "videos";

  // The video screen puts its storage button (delete all...) in the header
  // from an effect of its own; it would stay there, doing nothing, over the
  // chapters. The video screen sets it again when it mounts.
  useEffect(() => {
    if (showing === "chapters") {
      navigation.setOptions({ headerRight: () => null });
    }
  }, [navigation, showing]);

  if (!manhwa) return <VideoDownloads />;

  return (
    <View style={styles.screen}>
      <View style={styles.control}>
        <SegmentedControl
          segments={[
            { value: "videos", label: t("adafin.shell.downloads_videos") },
            { value: "chapters", label: t("adafin.shell.downloads_chapters") },
          ]}
          value={showing}
          onChange={setSegment}
          accessibilityLabel={t("adafin.shell.downloads_kind")}
        />
      </View>
      <View style={styles.screen}>
        {showing === "videos" ? <VideoDownloads /> : <ChapterDownloads />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  control: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 8,
    paddingBottom: 4,
  },
});
