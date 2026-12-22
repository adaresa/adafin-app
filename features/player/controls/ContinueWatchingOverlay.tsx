import { deactivateKeepAwake } from "expo-keep-awake";
import type React from "react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide, withAlpha } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { TideText } from "@/design/components/TideText";
import useRouter from "@/hooks/useAppRouter";

export interface ContinueWatchingOverlayProps {
  goToNextItem: (options: { isAutoPlay: boolean }) => void;
}

const ContinueWatchingOverlay: React.FC<ContinueWatchingOverlayProps> = ({
  goToNextItem,
}) => {
  const router = useRouter();
  const { t } = useTranslation();

  // The screen may sleep under the prompt: mpv can reach EOF without a pause
  // event, which is what releases the wake lock otherwise.
  useEffect(() => {
    deactivateKeepAwake().catch(() => {});
  }, []);

  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <TideText
        variant='detailTitle'
        accessibilityRole='header'
        style={styles.title}
      >
        {t("player.still_watching")}
      </TideText>
      <View style={styles.actions}>
        <Button
          icon='play'
          label={t("player.continue_watching")}
          onPress={() => goToNextItem({ isAutoPlay: false })}
        />
        <Button
          variant='quiet'
          label={t("player.go_back")}
          onPress={() => router.back()}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 50,
    alignItems: "center",
    justifyContent: "center",
    gap: 24,
    padding: 24,
    backgroundColor: withAlpha(tide.reader, 0.82),
  },
  title: { textAlign: "center" },
  actions: { width: "100%", maxWidth: 320, gap: 12 },
});

export default ContinueWatchingOverlay;
