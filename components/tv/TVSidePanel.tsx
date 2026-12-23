import { type FC, type ReactNode, useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, TVFocusGuideView } from "react-native";
import { TVSheetTiming } from "@/constants/TVSheet";
import { tide, withAlpha } from "@/design/colors";
import { scaleSize } from "@/utils/scaleSize";
import { TVText } from "./TVText";

const TRAVEL = scaleSize(120);

/** The TV's menu: a panel along the right edge that keeps the focus until it closes. */
export const TVSidePanel: FC<{
  title: string;
  /** At 1080p. */
  width?: number;
  children: ReactNode;
}> = ({ title, width = 720, children }) => {
  const open = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(open, {
      toValue: 1,
      duration: TVSheetTiming.fadeInMs,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [open]);

  return (
    <Animated.View style={[styles.overlay, { opacity: open }]}>
      <Animated.View
        style={[
          styles.panel,
          {
            width: scaleSize(width),
            transform: [
              {
                translateX: open.interpolate({
                  inputRange: [0, 1],
                  outputRange: [TRAVEL, 0],
                }),
              },
            ],
          },
        ]}
      >
        <TVFocusGuideView
          autoFocus
          trapFocusUp
          trapFocusDown
          trapFocusLeft
          trapFocusRight
          style={styles.content}
        >
          <TVText variant='title' numberOfLines={1} style={styles.title}>
            {title}
          </TVText>
          {children}
        </TVFocusGuideView>
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "flex-end",
    backgroundColor: withAlpha(tide.reader, 0.45),
  },
  panel: { height: "100%", backgroundColor: tide.sheet },
  content: { flex: 1, paddingTop: scaleSize(64) },
  title: {
    paddingHorizontal: scaleSize(56),
    marginBottom: scaleSize(24),
  },
});
