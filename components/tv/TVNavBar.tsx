import type React from "react";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Pressable,
  StyleProp,
  StyleSheet,
  type ViewInstance,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTVFocusAnimation } from "@/components/tv/hooks/useTVFocusAnimation";
import { TVFocusRow } from "@/components/tv/TVFocusRow";
import { TVText } from "@/components/tv/TVText";
import { tide, withAlpha } from "@/design/colors";
import { radii } from "@/design/space";
import { FOCUS_TV_NAV_BAR, TV_NAV_BAR_FOCUSED } from "@/utils/atoms/tvNavBar";
import { eventBus } from "@/utils/eventBus";
import { requestTVFocus } from "@/utils/requestTVFocus";
import { scaleSize } from "@/utils/scaleSize";

export interface TVNavBarTab {
  key: string;
  label: string;
}

export interface TVNavBarProps {
  tabs: TVNavBarTab[];
  activeTabKey: string;
  onTabChange: (key: string) => void;
  style?: StyleProp<ViewStyle>;
  /**
   * Out of sight and out of the remote's reach. Not unmounted: on its way back
   * the active tab's preferred focus would pull the focus off the page.
   */
  hidden?: boolean;
  /** Out of sight while the page under it is on, until the remote comes up to it. */
  stepsAside?: boolean;
  /** Under a panel: stays as it looks, out of the remote's reach. */
  covered?: boolean;
}

const TVNavBarTabItem: React.FC<{
  label: string;
  isActive: boolean;
  onSelect: () => void;
  onFocusChange: (focused: boolean) => void;
  refSetter?: (view: ViewInstance | null) => void;
  hasTVPreferredFocus: boolean;
  focusable: boolean;
  testID: string;
}> = ({
  label,
  isActive,
  onSelect,
  onFocusChange,
  refSetter,
  hasTVPreferredFocus,
  focusable,
  testID,
}) => {
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation({
      scaleAmount: 1.05,
      duration: 120,
      onFocus: () => onFocusChange(true),
      onBlur: () => onFocusChange(false),
    });

  const fill = focused
    ? tide.text
    : isActive
      ? withAlpha(tide.text, 0.16)
      : "transparent";

  return (
    <Pressable
      ref={refSetter}
      testID={testID}
      onPress={onSelect}
      onFocus={handleFocus}
      onBlur={handleBlur}
      hasTVPreferredFocus={hasTVPreferredFocus}
      focusable={focusable}
    >
      <Animated.View
        style={[animatedStyle, styles.tab, { backgroundColor: fill }]}
      >
        <TVText
          variant={isActive || focused ? "label" : "body"}
          color={focused ? "bg" : isActive ? "text" : "textBody"}
        >
          {label}
        </TVText>
      </Animated.View>
    </Pressable>
  );
};

export const TVNavBar: React.FC<TVNavBarProps> = ({
  tabs,
  activeTabKey,
  onTabChange,
  style,
  hidden = false,
  stepsAside = false,
  covered = false,
}) => {
  const [activeView, setActiveView] = useState<ViewInstance | null>(null);
  const [focusedTab, setFocusedTab] = useState<string | null>(null);
  const out = hidden || (stepsAside && focusedTab === null);
  const opacity = useRef(new Animated.Value(out ? 0 : 1)).current;
  useEffect(() => {
    Animated.timing(opacity, {
      toValue: out ? 0 : 1,
      duration: hidden ? 0 : 160,
      useNativeDriver: true,
    }).start();
  }, [opacity, out, hidden]);

  const reached = focusedTab !== null;
  useEffect(() => {
    if (reached) eventBus.emit(TV_NAV_BAR_FOCUSED);
  }, [reached]);
  useEffect(
    () => eventBus.on(FOCUS_TV_NAV_BAR, () => requestTVFocus(activeView)),
    [activeView],
  );

  const insets = useSafeAreaInsets();

  // The app opens on its page: only after a change of tab does the bar ask for
  // the focus, which may otherwise reach it last and take it off the page.
  const opened = useRef(activeTabKey);
  const moved = useRef(false);
  moved.current ||= activeTabKey !== opened.current;

  if (tabs.length === 0) return null;

  return (
    <Animated.View
      pointerEvents={hidden ? "none" : "auto"}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      style={[
        { paddingTop: insets.top + 16, paddingBottom: 8 },
        style,
        { opacity },
      ]}
    >
      {/* The remote comes up onto the page's own tab. No ScrollView: Android can
          focus one, and a hidden bar's took the focus where nobody sees it. */}
      <TVFocusRow
        entrance={hidden || covered ? null : activeView}
        style={styles.tabs}
      >
        {tabs.map((tab) => (
          <TVNavBarTabItem
            key={tab.key}
            label={tab.label}
            isActive={tab.key === activeTabKey}
            onSelect={() => onTabChange(tab.key)}
            onFocusChange={(focused) =>
              setFocusedTab((held) =>
                focused ? tab.key : held === tab.key ? null : held,
              )
            }
            refSetter={tab.key === activeTabKey ? setActiveView : undefined}
            hasTVPreferredFocus={moved.current && tab.key === activeTabKey}
            focusable={!hidden && !covered}
            testID={`tv-nav-${tab.key.replace(/[()]/g, "")}`}
          />
        ))}
      </TVFocusRow>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", justifyContent: "center", gap: scaleSize(12) },
  tab: {
    borderRadius: radii.capsule,
    paddingHorizontal: scaleSize(30),
    paddingVertical: scaleSize(12),
  },
});
