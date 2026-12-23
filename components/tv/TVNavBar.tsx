import React from "react";
import {
  Animated,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTVFocusAnimation } from "@/components/tv/hooks/useTVFocusAnimation";
import { TVText } from "@/components/tv/TVText";
import { TVPadding } from "@/constants/TVSizes";
import { tide, withAlpha } from "@/design/colors";
import { radii } from "@/design/space";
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
}

const TVNavBarTabItem: React.FC<{
  label: string;
  isActive: boolean;
  onSelect: () => void;
  onLayout: (e: {
    nativeEvent: { layout: { x: number; width: number } };
  }) => void;
  hasTVPreferredFocus: boolean;
  testID: string;
}> = ({ label, isActive, onSelect, onLayout, hasTVPreferredFocus, testID }) => {
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation({
      scaleAmount: 1.05,
      duration: 120,
    });

  const fill = focused
    ? tide.text
    : isActive
      ? withAlpha(tide.text, 0.16)
      : "transparent";

  return (
    <Pressable
      testID={testID}
      onPress={onSelect}
      onFocus={handleFocus}
      onBlur={handleBlur}
      hasTVPreferredFocus={hasTVPreferredFocus}
      onLayout={onLayout}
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
}) => {
  const scrollRef = React.useRef<ScrollViewInstance>(null);
  const tabLayouts = React.useRef<Record<string, { x: number; width: number }>>(
    {},
  );
  const insets = useSafeAreaInsets();

  const handleTabLayout = React.useCallback(
    (key: string) =>
      (e: { nativeEvent: { layout: { x: number; width: number } } }) => {
        tabLayouts.current[key] = e.nativeEvent.layout;
      },
    [],
  );

  const handleTabChange = React.useCallback(
    (key: string) => {
      onTabChange(key);

      const layout = tabLayouts.current[key];
      if (layout && scrollRef.current) {
        scrollRef.current.scrollTo({
          x: Math.max(0, layout.x - TVPadding.horizontal / 2),
          animated: true,
        });
      }
    },
    [onTabChange],
  );

  if (tabs.length === 0) return null;

  return (
    <View style={[{ paddingTop: insets.top + 16, paddingBottom: 8 }, style]}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps='handled'
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          gap: scaleSize(12),
        }}
      >
        {tabs.map((tab) => (
          <TVNavBarTabItem
            key={tab.key}
            label={tab.label}
            isActive={tab.key === activeTabKey}
            onSelect={() => handleTabChange(tab.key)}
            onLayout={handleTabLayout(tab.key)}
            hasTVPreferredFocus={tab.key === activeTabKey}
            testID={`tv-nav-${tab.key.replace(/[()]/g, "")}`}
          />
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  tab: {
    borderRadius: radii.capsule,
    paddingHorizontal: scaleSize(30),
    paddingVertical: scaleSize(12),
  },
});
