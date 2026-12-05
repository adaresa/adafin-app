import type { PropsWithChildren } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TV_TOP_TAB_BAR_CLEARANCE } from "@/constants/TVSizes";

// Only Android TV draws its tabs as a JS bar over the page; Apple TV's is native and opaque.
const tabBarOverPage = () => Platform.OS === "android";

// On Android TV the bar has no background, so content scrolling up is cut off where the bar ends.
export function TVBelowTabBar({ children }: PropsWithChildren) {
  const insets = useSafeAreaInsets();

  return (
    <View
      testID='tv-below-tab-bar'
      style={
        tabBarOverPage()
          ? {
              flex: 1,
              marginTop: insets.top + TV_TOP_TAB_BAR_CLEARANCE,
              overflow: "hidden",
            }
          : { flex: 1 }
      }
    >
      {children}
    </View>
  );
}

// Where content starts to rest `top` points below the screen top, safe area included. On Android TV
// the area starts where the bar ends, so a `top` above that rests at the area's top.
export function useTVBelowTabBarContentTop(top: number): number {
  const insets = useSafeAreaInsets();
  return tabBarOverPage()
    ? Math.max(0, top - TV_TOP_TAB_BAR_CLEARANCE)
    : insets.top + top;
}
