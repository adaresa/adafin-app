import { type FC, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Button } from "@/design/components/Button";
import { duration } from "@/design/motion";
import { useControlsSafeAreaInsets } from "@/hooks/useControlsSafeAreaInsets";
import { CONTROLS_CONSTANTS } from "./constants";
import { useAutoHide } from "./hooks/useAutoHide";

/** Over the whole player while locked: a touch, or Android's back, only shows the way out. */
export const LockedOverlay: FC<{ onUnlock: () => void }> = ({ onUnlock }) => {
  const { t } = useTranslation();
  const insets = useControlsSafeAreaInsets();
  // Shown at first, so it is known before it is needed.
  const [revealed, setRevealed] = useState(true);
  const opacity = useSharedValue(1);

  const keep = useAutoHide({
    active: revealed,
    timeout: CONTROLS_CONSTANTS.TIMEOUT,
    onHide: () => setRevealed(false),
  });
  const reveal = useCallback(() => {
    setRevealed(true);
    keep();
  }, [keep]);

  useEffect(() => {
    opacity.value = withTiming(revealed ? 1 : 0, { duration: duration.fast });
  }, [revealed, opacity]);
  const buttonStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        reveal();
        return true;
      },
    );
    return () => subscription.remove();
  }, [reveal]);

  return (
    <View style={styles.layer} accessibilityViewIsModal>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={reveal}
        // The button inside is what a screen reader needs, once it shows.
        accessible={!revealed}
        accessibilityLabel={t("player.controls_locked")}
        accessibilityRole='button'
      >
        {/* At the top: subtitles stand higher or lower with their size and the way the phone is held. */}
        <Animated.View
          style={[styles.button, { top: insets.top + 12 }, buttonStyle]}
          pointerEvents={revealed ? "box-none" : "none"}
        >
          <Button
            variant='quiet'
            icon='unlock'
            label={t("player.unlock")}
            onPress={onUnlock}
          />
        </Animated.View>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, zIndex: 40 },
  button: { position: "absolute", left: 0, right: 0, alignItems: "center" },
});
