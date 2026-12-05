import { BlurView } from "expo-blur";
import {
  type ComponentRef,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/design/colors";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";
import { useReduceMotion } from "@/design/useReduceMotion";
import { useHaptic } from "@/hooks/useHaptic";
import {
  FLOATING_BAR_HEIGHT,
  FLOATING_BAR_INSET,
  floatingBarLayout,
} from "./floatingTabBarLayout";
import { type TabBarGlyph, TabBarIcon } from "./TabBarIcon";

export interface FloatingTab {
  name: string;
  label: string;
  glyph: TabBarGlyph;
}

export interface FloatingTabBarProps {
  tabs: FloatingTab[];
  search: FloatingTab;
  /** The selected tab's name, the search tab's included. */
  selected: string;
  onPress: (name: string) => void;
  /** The view the bar blurs: the tabs' content, never the bar's own parent. */
  blurTarget: RefObject<ComponentRef<typeof View> | null>;
  /** Out of the way, as for a sheet that covers the tab. */
  hidden?: boolean;
}

// RenderEffect blur (Android 12+). Older phones get a frosted solid.
const CAN_BLUR = Platform.OS === "android" && Number(Platform.Version) >= 31;

const ICON = 26;
const SEARCH_ICON = 24;
const LABEL_SIZE = 10;
/** The glass's own colour over the blur, darker than Tide's panels: it sits over artwork and text alike. */
const BAR_TINT = "rgba(28, 26, 33, 0.42)";
const BAR_SOLID = "rgba(28, 26, 33, 0.96)";
const SELECTION = "rgba(255, 255, 255, 0.12)";
const SELECTION_PRESSED = "rgba(255, 255, 255, 0.18)";
const EDGE = "rgba(255, 255, 255, 0.12)";
const EDGE_TOP = "rgba(255, 255, 255, 0.2)";
const PRESS_LIFT = 1.06;

const slide = { damping: 20, stiffness: 260, mass: 0.8 };

/**
 * Android's tab bar, drawn as iOS 26 draws its own: a floating capsule of tabs
 * over the content with a glass selection that slides between them, and
 * search as its own round button. The tabs stay React Navigation's native
 * tabs underneath (hidden bar); this only draws and selects them.
 */
export function FloatingTabBar({
  tabs,
  search,
  selected,
  onPress,
  blurTarget,
  hidden = false,
}: FloatingTabBarProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const haptic = useHaptic("selection");
  const layout = floatingBarLayout({
    windowWidth: width,
    insetLeft: insets.left,
    insetRight: insets.right,
    insetBottom: insets.bottom,
    tabCount: tabs.length,
  });

  const selectedIndex = tabs.findIndex((tab) => tab.name === selected);
  const searchSelected = selected === search.name;

  // The selection capsule: where it is, how lifted, and whether it shows.
  const x = useSharedValue(Math.max(0, selectedIndex) * layout.tabWidth);
  const lift = useSharedValue(1);
  const visible = useSharedValue(selectedIndex >= 0 ? 1 : 0);
  // Press handlers can run with an older render's props: read these instead.
  const selectedRef = useRef(selectedIndex);
  selectedRef.current = selectedIndex;
  const tabWidthRef = useRef(layout.tabWidth);
  tabWidthRef.current = layout.tabWidth;
  const committed = useRef(false);

  useEffect(() => {
    if (selectedIndex < 0) {
      visible.value = withTiming(0, { duration: 160 });
      return;
    }
    const to = selectedIndex * layout.tabWidth;
    x.value = reduceMotion ? to : withSpring(to, slide);
    visible.value = withTiming(1, { duration: 160 });
  }, [selectedIndex, layout.tabWidth, reduceMotion, x, visible]);

  const selectionStyle = useAnimatedStyle(() => ({
    opacity: visible.value,
    transform: [{ translateX: x.value }, { scale: lift.value }],
  }));

  const pressIn = (index: number) => {
    committed.current = false;
    if (reduceMotion) return;
    // As on iOS, the glass moves under the finger and lifts.
    x.value = withSpring(index * tabWidthRef.current, slide);
    visible.value = withTiming(1, { duration: 120 });
    lift.value = withSpring(PRESS_LIFT, slide);
  };

  const pressOut = () => {
    lift.value = withSpring(1, slide);
    // A press that was released elsewhere (cancelled) returns the glass to the
    // selected tab. Checked after the event: onPress may come after onPressOut.
    setTimeout(() => {
      if (committed.current) return;
      const index = selectedRef.current;
      if (index >= 0) {
        x.value = withSpring(index * tabWidthRef.current, slide);
      } else {
        visible.value = withTiming(0, { duration: 160 });
      }
    }, 0);
  };

  const press = (name: string) => {
    committed.current = true;
    if (name !== selected) haptic();
    onPress(name);
  };

  // Hidden while the keyboard is up, as the system bar is, and under sheets.
  const keyboard = useKeyboardShown();
  const away = keyboard || hidden;
  const shown = useSharedValue(away ? 0 : 1);
  useEffect(() => {
    shown.value = withTiming(away ? 0 : 1, { duration: 180 });
  }, [away, shown]);
  const barStyle = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - shown.value) * 24 }],
  }));

  const capsule = { borderRadius: FLOATING_BAR_HEIGHT / 2 };
  const selectionHeight = FLOATING_BAR_HEIGHT - 2 * FLOATING_BAR_INSET;

  return (
    // One tab list, search included, as TalkBack should read it.
    <Animated.View
      accessibilityRole='tablist'
      accessibilityElementsHidden={away}
      importantForAccessibility={away ? "no-hide-descendants" : "auto"}
      pointerEvents={away ? "none" : "box-none"}
      style={[
        styles.root,
        { bottom: layout.bottom, height: FLOATING_BAR_HEIGHT },
        barStyle,
      ]}
    >
      <View
        style={[
          styles.bar,
          capsule,
          { left: layout.barLeft, width: layout.barWidth },
        ]}
      >
        <Glass target={blurTarget} radius={FLOATING_BAR_HEIGHT / 2} />
        <Animated.View
          pointerEvents='none'
          style={[
            styles.selection,
            {
              left: FLOATING_BAR_INSET,
              top: FLOATING_BAR_INSET,
              width: layout.tabWidth,
              height: selectionHeight,
              borderRadius: selectionHeight / 2,
            },
            selectionStyle,
          ]}
        />
        <View style={[styles.tabs, { paddingHorizontal: FLOATING_BAR_INSET }]}>
          {tabs.map((tab, index) => {
            const isSelected = index === selectedIndex;
            const color = isSelected ? tide.accentText : tide.text;
            return (
              <Pressable
                key={tab.name}
                accessibilityRole='tab'
                accessibilityLabel={tab.label}
                accessibilityState={{ selected: isSelected }}
                onPressIn={() => pressIn(index)}
                onPressOut={pressOut}
                onPress={() => press(tab.name)}
                style={[
                  styles.tab,
                  { width: layout.tabWidth },
                  layout.wide && styles.tabWide,
                ]}
              >
                <TabBarIcon
                  glyph={tab.glyph}
                  filled={isSelected}
                  color={color}
                  knockout={tide.bg}
                  size={ICON}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
                  style={[
                    styles.label,
                    layout.wide && styles.labelWide,
                    { color },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <Pressable
        accessibilityRole='tab'
        accessibilityLabel={search.label}
        accessibilityState={{ selected: searchSelected }}
        onPress={() => press(search.name)}
        style={({ pressed }) => [
          styles.search,
          capsule,
          { left: layout.searchLeft, width: FLOATING_BAR_HEIGHT },
          pressed && !reduceMotion && styles.searchPressed,
        ]}
      >
        {({ pressed }) => (
          <>
            <Glass target={blurTarget} radius={FLOATING_BAR_HEIGHT / 2} />
            {searchSelected || pressed ? (
              <View
                pointerEvents='none'
                style={[
                  styles.searchSelection,
                  {
                    borderRadius: selectionHeight / 2,
                    backgroundColor: pressed ? SELECTION_PRESSED : SELECTION,
                  },
                ]}
              />
            ) : null}
            <TabBarIcon
              glyph={search.glyph}
              filled={searchSelected}
              color={searchSelected ? tide.accentText : tide.text}
              knockout={tide.bg}
              size={SEARCH_ICON}
            />
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

/** The bar's material: the content behind it blurred, a dark tint, a lit hairline. */
function Glass({
  target,
  radius,
}: {
  target: RefObject<ComponentRef<typeof View> | null>;
  radius: number;
}) {
  const shape = { borderRadius: radius };
  return (
    <View
      pointerEvents='none'
      style={[StyleSheet.absoluteFill, shape, styles.clip]}
    >
      {CAN_BLUR ? (
        <>
          <BlurView
            intensity={60}
            tint='systemUltraThinMaterialDark'
            blurMethod='dimezisBlurViewSdk31Plus'
            blurTarget={target}
            blurReductionFactor={2.5}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[StyleSheet.absoluteFill, { backgroundColor: BAR_TINT }]}
          />
        </>
      ) : (
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: BAR_SOLID }]}
        />
      )}
      <View style={[StyleSheet.absoluteFill, shape, styles.edge]} />
    </View>
  );
}

function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setShown(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return shown;
}

const styles = StyleSheet.create({
  // Laid out left to right in every locale: the selection's offset counts from the left.
  root: { position: "absolute", left: 0, right: 0, direction: "ltr" },
  bar: { position: "absolute", top: 0, bottom: 0 },
  clip: { overflow: "hidden" },
  edge: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: EDGE,
    borderTopColor: EDGE_TOP,
  },
  selection: { position: "absolute", backgroundColor: SELECTION },
  tabs: { flex: 1, flexDirection: "row", alignItems: "stretch" },
  tab: {
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
  },
  tabWide: { flexDirection: "row", gap: 8 },
  label: {
    fontSize: LABEL_SIZE,
    lineHeight: 13,
    fontWeight: "600",
    letterSpacing: 0.1,
    includeFontPadding: false,
  },
  labelWide: { fontSize: 13, lineHeight: 16 },
  search: {
    position: "absolute",
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  searchPressed: { transform: [{ scale: PRESS_LIFT }] },
  searchSelection: {
    position: "absolute",
    top: FLOATING_BAR_INSET,
    bottom: FLOATING_BAR_INSET,
    left: FLOATING_BAR_INSET,
    right: FLOATING_BAR_INSET,
  },
});
