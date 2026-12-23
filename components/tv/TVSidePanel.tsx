import { type FC, type ReactNode, useEffect, useRef } from "react";
import {
  Animated,
  Easing,
  StyleSheet,
  TVFocusGuideView,
  View,
} from "react-native";
import { TVSheetTiming } from "@/constants/TVSheet";
import { tide, withAlpha } from "@/design/colors";
import { scaleSize } from "@/utils/scaleSize";
import { TVText } from "./TVText";

const TRAVEL = scaleSize(120);

/** The TV's menu: a panel along the right edge that keeps the focus until it closes. */
export const TVSidePanel: FC<{
  title: string;
  /** What it is about, under the title. */
  subtitle?: string;
  /** At 1080p. */
  width?: number;
  children: ReactNode;
}> = ({ title, subtitle, width = 720, children }) => {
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
          <View style={styles.head}>
            <TVText variant='title' numberOfLines={1}>
              {title}
            </TVText>
            {subtitle ? (
              <TVText color='text2' numberOfLines={1}>
                {subtitle}
              </TVText>
            ) : null}
          </View>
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
  head: {
    paddingHorizontal: scaleSize(56),
    marginBottom: scaleSize(24),
  },
});
