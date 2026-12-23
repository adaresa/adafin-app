import { deactivateKeepAwake } from "expo-keep-awake";
import { type FC, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, TVFocusGuideView } from "react-native";
import { TVPill } from "@/components/tv/TVPill";
import { TVText } from "@/components/tv/TVText";
import { tide, withAlpha } from "@/design/colors";
import { scaleSize } from "@/utils/scaleSize";

/** "Are you still watching?", in autoplay's place. Back leaves, as its second button does. */
export const TVStillWatching: FC<{
  onContinue: () => void;
  onLeave: () => void;
}> = ({ onContinue, onLeave }) => {
  const { t } = useTranslation();

  // The screen saver may start under the prompt: mpv can reach the end without
  // the pause event that lets the screen sleep.
  useEffect(() => {
    deactivateKeepAwake().catch(() => {});
  }, []);

  return (
    <TVFocusGuideView
      autoFocus
      trapFocusUp
      trapFocusDown
      trapFocusLeft
      trapFocusRight
      style={styles.overlay}
    >
      <TVText variant='display'>{t("player.still_watching")}</TVText>
      <TVPill
        icon='play'
        label={t("player.continue_watching")}
        onPress={onContinue}
        hasTVPreferredFocus
      />
      <TVPill label={t("player.go_back")} onPress={onLeave} />
    </TVFocusGuideView>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 200,
    alignItems: "center",
    justifyContent: "center",
    gap: scaleSize(28),
    backgroundColor: withAlpha(tide.reader, 0.82),
  },
});
