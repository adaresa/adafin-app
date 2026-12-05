import { type ReactNode, useMemo, useRef } from "react";
import { Animated, Platform, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/design/colors";
import { TabHeader } from "@/design/components/TabHeader";
import { fontFamily, type } from "@/design/type";
import { AccountButton } from "./AccountButton";

// Android has no large title in its toolbar, so the title is set larger there.
const ANDROID_TITLE_SIZE = 26;

/**
 * A tab root's navigation title, which only the back button and pages that
 * copy its serif style show: the root itself draws `TabRootHeader`.
 */
export const tabRootHeaderOptions = {
  headerLargeTitle: Platform.OS === "ios",
  headerLargeTitleShadowVisible: false,
  headerLargeTitleStyle: {
    fontFamily: fontFamily.serif,
    fontSize: type.largeTitle.fontSize,
    fontWeight: "600" as const,
    color: tide.text,
  },
  headerTitleStyle: {
    fontFamily: fontFamily.serif,
    fontWeight: "600" as const,
    color: tide.text,
    ...(Platform.OS === "android" ? { fontSize: ANDROID_TITLE_SIZE } : {}),
  },
};

/** How far the page scrolls while the status bar's backdrop fades in. */
const STATUS_BACKDROP_FADE = 60;

export interface TabRootHeaderProps {
  /** The tab's title; Home leaves it out for the Adafin mark. */
  title?: string;
  /** The screen's own discs (`HeaderDisc`), left of the account's. */
  actions?: ReactNode;
  /** Over a hero's artwork. */
  overArtwork?: boolean;
}

/**
 * The top of every phone tab root (Home, Watch, Read, Downloads, Search):
 * drawn by the page at the top of its scroll content, never a navigation
 * header, so it scrolls away the same way on every tab. The account disc is
 * always last.
 */
export function TabRootHeader({
  title,
  actions,
  overArtwork,
}: TabRootHeaderProps) {
  return (
    <TabHeader
      title={title}
      overArtwork={overArtwork}
      trailing={
        <>
          {actions}
          <AccountButton />
        </>
      }
    />
  );
}

/** The scroll offset a tab root's `StatusBackdrop` follows. */
export function useTabRootScroll() {
  const scrollY = useRef(new Animated.Value(0)).current;
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
      }),
    [scrollY],
  );
  return { scrollY, onScroll };
}

/**
 * The page colour behind the status bar once content scrolls under it. Draw
 * it after the scroll view. A hero starts it where the hero's text reaches.
 */
export function StatusBackdrop({
  scrollY,
  from = 0,
}: {
  scrollY: Animated.Value;
  from?: number;
}) {
  const insets = useSafeAreaInsets();
  const opacity = scrollY.interpolate({
    inputRange: [from, from + STATUS_BACKDROP_FADE],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  return (
    <Animated.View
      pointerEvents='none'
      style={[styles.backdrop, { height: insets.top, opacity }]}
    />
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: tide.bg,
  },
});
